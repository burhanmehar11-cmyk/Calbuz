import { enabledConnections } from "@/lib/access";
import "server-only";
import { and, asc, eq, gt, inArray, isNotNull, isNull, lt, ne, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { Tx } from "@/db/create";
import {
  bookingCalendarEvents,
  bookingHosts,
  bookings,
  businesses,
  clients,
  integrationConnections,
  services,
  staff,
  type IntegrationConnection, type Business, type Service,
} from "@/db/schema";
import { cutOut, type BusyBlock } from "@/lib/availability";
import { extrasText } from "@/lib/extras";
import { recordEventSafe } from "../activity";
import { appUrl } from "../messages";
import { busyTimes, createCalendarEvent, createZoomMeeting, deleteCalendarEvent, deleteZoomMeeting, updateCalendarEvent } from "./apis";
import { IntegrationError } from "./oauth";

const CALENDARS = ["google_calendar", "outlook_calendar"] as const;
const BUSY_CACHE_MS = 60_000;

/* ---------- Busy times for the slot engine ---------- */

const busyCache = new Map<string, { at: number; blocks: { start: Date; end: Date }[] }>();

/**
 * Busy times from the business's connected calendars between two instants.
 * Cached a minute per calendar and range. A calendar that can't be read is
 * skipped (bookings stay open) and its error shows in Integrations.
 *
 * Events that CalBuz added are left out, because their bookings count already. If they counted again as busy time, a
 * class would close after its first booking, and in a whole business's calendar one booking would block everyone.
 */
export async function externalBusy(business: Business, from: Date, to: Date): Promise<BusyBlock[]> {
  const conns = await db
    .select()
    .from(integrationConnections)
    .where(
      and(
        eq(integrationConnections.businessId, business.id),
        inArray(integrationConnections.provider, [...CALENDARS]),
      ),
    );
  const read = enabledConnections(business, conns).filter((c) => c.status === "active" && c.settings.checkConflicts !== false);
  if (!read.length) return [];
  const blocks = await Promise.all(read.map((c) => cachedBusy(c, from, to)));
  // Read after the calendars, so that an event added just now is found too.
  const ours = await db
    .select({ connectionId: bookingCalendarEvents.connectionId, start: bookings.startAt, end: bookings.endAt })
    .from(bookingCalendarEvents)
    .innerJoin(bookings, eq(bookings.id, bookingCalendarEvents.bookingId))
    .where(and(eq(bookings.businessId, business.id), lt(bookings.startAt, to), gt(bookings.endAt, from)));
  return read.flatMap((c, i) =>
    cutOut(blocks[i], ours.filter((o) => o.connectionId === c.id)).map((b) => ({
      staffId: c.staffId,
      allResources: c.staffId === null,
      start: b.start,
      end: b.end,
    })),
  );
}

/** Looks at the business's calendars afresh next time: what's remembered can hold a booking that has just gone. */
export async function forgetBusyTimes(businessId: string) {
  const conns = await db.query.integrationConnections.findMany({ where: eq(integrationConnections.businessId, businessId), columns: { id: true } });
  for (const key of busyCache.keys()) if (conns.some((c) => key.startsWith(`${c.id}:`))) busyCache.delete(key);
}

async function cachedBusy(c: IntegrationConnection, from: Date, to: Date): Promise<{ start: Date; end: Date }[]> {
  const key = `${c.id}:${from.toISOString()}:${to.toISOString()}`;
  const hit = busyCache.get(key);
  if (hit && Date.now() - hit.at <= BUSY_CACHE_MS) return hit.blocks;
  try {
    const blocks = await busyTimes(c, from, to);
    busyCache.set(key, { at: Date.now(), blocks });
    if (busyCache.size > 500) busyCache.delete(busyCache.keys().next().value!);
    return blocks;
  } catch (err) {
    await noteError(c, err);
    return [];
  }
}

async function noteError(c: Pick<IntegrationConnection, "id">, err: unknown) {
  const code = err instanceof IntegrationError ? err.code : "error";
  console.error("[integrations]", c.id, err instanceof Error ? err.message : err);
  await db
    .update(integrationConnections)
    .set({ lastError: code.slice(0, 80), updatedAt: new Date() })
    .where(eq(integrationConnections.id, c.id));
}

/* ---------- Out to calendars and Zoom ---------- */

type Booking = typeof bookings.$inferSelect;

/**
 * Some bookings are one event and one meeting together: the seats of a class, and everyone who can make a meeting
 * poll's time. Finds everyone in it, or is undefined for a booking on its own. Below, both are called a class.
 */
function classOf(booking: Booking, service: Service): SQL | undefined {
  const poll = service.kind !== "group";
  if (poll && booking.source !== "poll") return undefined;
  return and(
    eq(bookings.serviceId, booking.serviceId),
    eq(bookings.startAt, booking.startAt),
    booking.staffId ? eq(bookings.staffId, booking.staffId) : isNull(bookings.staffId),
    poll ? eq(bookings.source, "poll") : undefined,
    ne(bookings.status, "cancelled"),
  );
}

/**
 * People who join or leave the same class at once take turns, so that only one of them makes or removes its event or
 * meeting. A step answers "wait" while another booking is still making it, and runs again once that's done. After 20
 * seconds (`waited`) it has to go ahead: the other one may have stopped halfway.
 */
async function takeTurns<T>(serviceId: string, step: (tx: Tx, waited: boolean) => Promise<T | "wait">): Promise<T> {
  for (let tries = 1; ; tries++) {
    const got = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`calendar:${serviceId}`}))`);
      return step(tx, tries > 40);
    });
    if (got !== "wait") return got as T;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

const meetingOf = {
  meetingProvider: bookings.meetingProvider,
  meetingUrl: bookings.meetingUrl,
  meetingExternalId: bookings.meetingExternalId,
};

/**
 * Gives a booking the meeting that the others in its class already have. If there is none, true means that this
 * booking is the one to make it in Zoom: it's claimed first, so two runs can't both make one.
 */
async function claimMeeting(booking: Booking, others: SQL | undefined, zoom: boolean): Promise<boolean> {
  return takeTurns<boolean>(booking.serviceId, async (tx, waited) => {
    const theirs = others
      ? await tx.select(meetingOf).from(bookings).where(and(others, isNotNull(bookings.meetingProvider))).orderBy(asc(bookings.createdAt))
      : [];
    const made = theirs.find((m) => m.meetingUrl);
    if (!made && theirs.length && !waited) return "wait";
    if (!made && !zoom) return false;
    const [mine] = await tx
      .update(bookings)
      .set(made ?? { meetingProvider: "zoom", meetingExternalId: "pending" })
      .where(and(eq(bookings.id, booking.id), isNull(bookings.meetingProvider)))
      .returning({ id: bookings.id });
    return !made && !!mine;
  });
}

/**
 * Claims a booking's event in one calendar. `joins` is the event that the others in its class already have there; the
 * booking gets their meeting too, if it needs one. Without it, this booking makes the event. Null when it has an event
 * already, or another run is making it.
 */
async function claimEvent(booking: Booking, connectionId: string, others: SQL | undefined, withMeet: boolean) {
  return takeTurns<{ id: string; joins?: string; meetingUrl?: string | null } | null>(booking.serviceId, async (tx, waited) => {
    const theirs = others
      ? await tx
          .select({ externalId: bookingCalendarEvents.externalId, ...meetingOf })
          .from(bookingCalendarEvents)
          .innerJoin(bookings, eq(bookings.id, bookingCalendarEvents.bookingId))
          .where(and(others, eq(bookingCalendarEvents.connectionId, connectionId)))
          .orderBy(asc(bookings.createdAt))
      : [];
    const made = theirs.find((e) => e.externalId !== "pending" && (e.meetingUrl || !withMeet));
    if (!made && !waited && theirs.some((e) => e.externalId === "pending")) return "wait";
    const [mine] = await tx
      .insert(bookingCalendarEvents)
      .values({ bookingId: booking.id, connectionId, externalId: made?.externalId ?? "pending" })
      .onConflictDoNothing()
      .returning({ id: bookingCalendarEvents.id });
    if (!mine) return null;
    if (made && withMeet) {
      const { meetingProvider, meetingUrl, meetingExternalId } = made;
      await tx
        .update(bookings)
        .set({ meetingProvider, meetingUrl, meetingExternalId })
        .where(and(eq(bookings.id, booking.id), isNull(bookings.meetingProvider)));
    }
    return { id: mine.id, joins: made?.externalId, meetingUrl: made?.meetingUrl };
  });
}

const openInCalbuz = () => `Open in CalBuz: ${appUrl("/app/bookings")}`;

/**
 * What a class's event says. Its title can be the name of the meeting, which everyone in it sees, so it names no one.
 * The text is only for the owner. Calendars take about 8,000 characters.
 */
async function classEvent(everyone: SQL, service: string, host: string | null | undefined) {
  const people = await db
    .select({ name: clients.name, phone: clients.phone, email: clients.email, code: bookings.code, extras: bookings.extras })
    .from(bookings)
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .where(and(everyone, ne(bookings.status, "pending_approval")))
    .orderBy(asc(bookings.createdAt));
  const lines = people.map((p) => `- ${[p.name, p.phone, p.email, `booking #${p.code}`, p.extras?.length ? `extras: ${extrasText(p.extras)}` : null].filter(Boolean).join(", ")}`);
  let shown = 0;
  for (let size = 0; shown < lines.length && size + lines[shown].length < 7000; shown++) size += lines[shown].length + 1;
  return {
    title: `${service} (${people.length} booked)`,
    description: [
      ...lines.slice(0, shown),
      shown < lines.length ? `and ${lines.length - shown} more in CalBuz` : null,
      host ? `With: ${host}` : null,
      openInCalbuz(),
    ].filter(Boolean).join("\n"),
  };
}

/** Writes who's coming into a class's event. Looks again afterwards, in case someone joined or left meanwhile. */
async function updateClassEvent(conn: IntegrationConnection, externalId: string): Promise<void> {
  const holdsTeamsMeeting = await db.$count(
    bookings,
    and(eq(bookings.businessId, conn.businessId), eq(bookings.meetingProvider, "teams"), eq(bookings.meetingExternalId, externalId)),
  );
  let written = "";
  for (let tries = 0; tries < 5; tries++) {
    const [one] = await db
      .select({ booking: bookings, service: services, host: staff.name })
      .from(bookingCalendarEvents)
      .innerJoin(bookings, eq(bookings.id, bookingCalendarEvents.bookingId))
      .innerJoin(services, eq(services.id, bookings.serviceId))
      .leftJoin(staff, eq(staff.id, bookings.staffId))
      .where(and(eq(bookingCalendarEvents.connectionId, conn.id), eq(bookingCalendarEvents.externalId, externalId)))
      .limit(1);
    const everyone = one && classOf(one.booking, one.service);
    if (!everyone) return;
    const { title, description } = await classEvent(everyone, one.service.name, one.host);
    const text = holdsTeamsMeeting ? { title } : { title, description };
    if (JSON.stringify(text) === written) return;
    await updateCalendarEvent(conn, externalId, text);
    written = JSON.stringify(text);
  }
}

/**
 * For a confirmed booking: the Zoom meeting (Zoom services), and an event in
 * each connected calendar that covers this person (with a Meet or Teams link
 * for services that have no fixed link). The seats of a class share one event
 * per calendar and one meeting. Safe to call again: each step is claimed first
 * and skipped once done. Marks the booking synced when nothing is left to do;
 * the reminders job retries the rest.
 */
export async function syncBooking(bookingId: string, now = new Date()): Promise<void> {
  const booking = await db.query.bookings.findFirst({ where: eq(bookings.id, bookingId) });
  if (!booking || booking.integrationsSyncedAt) return;
  if (booking.status !== "confirmed" || booking.endAt <= now) return;
  const [business, service, client, person] = await Promise.all([
    db.query.businesses.findFirst({ where: eq(businesses.id, booking.businessId) }),
    db.query.services.findFirst({ where: eq(services.id, booking.serviceId) }),
    db.query.clients.findFirst({ where: eq(clients.id, booking.clientId) }),
    booking.staffId ? db.query.staff.findFirst({ where: eq(staff.id, booking.staffId) }) : Promise.resolve(undefined),
  ]);
  if (!business || business.suspendedAt || !service || !client) return;
  const everyone = classOf(booking, service);
  const others = everyone && and(everyone, ne(bookings.id, booking.id));
  // A collective booking goes on every host's calendar.
  const hostIds = new Set<string | null>([
    booking.staffId,
    ...(await db.select({ id: bookingHosts.staffId }).from(bookingHosts).where(eq(bookingHosts.bookingId, booking.id))).map((h) => h.id),
  ]);
  const accounts = await db
    .select()
    .from(integrationConnections)
    .where(eq(integrationConnections.businessId, business.id))
    .orderBy(asc(integrationConnections.createdAt));
  const conns = enabledConnections(business, accounts).filter((c) => c.status === "active");
  let failed = false;

  // The meeting others in the class already have, or a new one in Zoom.
  const zoom = service.locationKind === "zoom" ? conns.find((c) => c.provider === "zoom") : undefined;
  if (!booking.meetingProvider && (others || zoom)) {
    if ((await claimMeeting(booking, others, !!zoom)) && zoom) {
      try {
        const m = await createZoomMeeting(zoom, {
          // Everyone in the meeting sees its name.
          topic: `${everyone ? service.name : `${service.name}: ${client.name}`} with ${person?.name ?? business.name}`,
          start: booking.startAt,
          minutes: service.durationMinutes,
        });
        await db.update(bookings).set({ meetingUrl: m.joinUrl, meetingExternalId: m.id }).where(eq(bookings.id, booking.id));
        await used(zoom);
      } catch (err) {
        failed = true;
        await db.update(bookings).set({ meetingProvider: null, meetingExternalId: null }).where(eq(bookings.id, booking.id));
        await noteError(zoom, err);
        await syncEvent(booking, "integration.meeting_failed", "failed", err);
      }
    }
  }
  const [meeting] = await db.select(meetingOf).from(bookings).where(eq(bookings.id, booking.id));
  let meetingUrl = meeting?.meetingUrl ?? null;

  // Calendar events for whoever's calendar covers this booking.
  // Meet links come with a Google Calendar event, Teams links with an Outlook one.
  const calendars = conns.filter(
    (c) =>
      (CALENDARS as readonly string[]).includes(c.provider) &&
      c.settings.addEvents !== false &&
      (c.staffId === null || hostIds.has(c.staffId)),
  );
  const meetKind = service.locationKind === "google_meet" || service.locationKind === "teams" ? service.locationKind : null;
  const meetCalendar = meetKind === "teams" ? "outlook_calendar" : "google_calendar";
  const meetHost =
    meetKind && !service.locationDetail && !meeting?.meetingProvider ? calendars.find((c) => c.provider === meetCalendar) : undefined;
  // It goes first, so the link is known when the other calendars get their event.
  for (const c of meetHost ? [meetHost, ...calendars.filter((c) => c !== meetHost)] : calendars) {
    const withMeet = c === meetHost;
    const claim = await claimEvent(booking, c.id, others, withMeet);
    if (!claim) continue; // done already, or another run has it
    try {
      if (claim.joins) {
        if (withMeet) meetingUrl = claim.meetingUrl ?? null;
        await updateClassEvent(c, claim.joins);
      } else {
        const text = everyone
          ? await classEvent(everyone, service.name, person?.name)
          : {
              title: `${service.name}: ${client.name}`,
              description: [
                `Client: ${client.name}`,
                client.phone ? `Phone: ${client.phone}` : null,
                client.email ? `Email: ${client.email}` : null,
                person ? `With: ${person.name}` : null,
                booking.extras?.length ? `Extras: ${extrasText(booking.extras)}` : null,
                `Booking #${booking.code}`,
                openInCalbuz(),
              ].filter(Boolean).join("\n"),
            };
        const ev = await createCalendarEvent(c, {
          title: text.title,
          // The text of an event with a Teams meeting can't be changed later, so a class's list would soon be wrong.
          description: everyone && withMeet && meetKind === "teams" ? openInCalbuz() : text.description,
          start: booking.startAt,
          end: booking.endAt,
          location: meetingUrl ?? business.address ?? service.locationDetail,
          withMeet,
        });
        await db.transaction(async (tx) => {
          if (ev.meetUrl) {
            await tx
              .update(bookings)
              .set({ meetingProvider: meetKind ?? "google_meet", meetingUrl: ev.meetUrl, meetingExternalId: ev.id })
              .where(and(eq(bookings.id, booking.id), isNull(bookings.meetingProvider)));
          }
          await tx.update(bookingCalendarEvents).set({ externalId: ev.id }).where(eq(bookingCalendarEvents.id, claim.id));
        });
        if (ev.meetUrl) meetingUrl = ev.meetUrl;
      }
      await used(c);
    } catch (err) {
      failed = true;
      await db.delete(bookingCalendarEvents).where(eq(bookingCalendarEvents.id, claim.id));
      await noteError(c, err);
      await syncEvent(booking, "integration.event_failed", "failed", err, c.provider);
    }
  }

  if (!failed) {
    await db.update(bookings).set({ integrationsSyncedAt: now }).where(eq(bookings.id, booking.id));
    if (calendars.length || zoom) await syncEvent(booking, "integration.booking_synced", "ok");
  }
}

/**
 * After a cancellation or a move: takes a booking out of its calendar events and Zoom meeting. They're deleted when
 * nobody else in the class or poll has them.
 */
export async function unsyncBooking(bookingId: string): Promise<void> {
  const booking = await db.query.bookings.findFirst({ where: eq(bookings.id, bookingId) });
  if (!booking) return;
  const rows = await db
    .select({ row: bookingCalendarEvents, conn: integrationConnections })
    .from(bookingCalendarEvents)
    .innerJoin(integrationConnections, eq(integrationConnections.id, bookingCalendarEvents.connectionId))
    .where(eq(bookingCalendarEvents.bookingId, booking.id));
  for (const { row, conn } of rows) {
    if (row.externalId === "pending") continue;
    const others = await takeTurns<number>(booking.serviceId, async (tx) => {
      await tx.delete(bookingCalendarEvents).where(eq(bookingCalendarEvents.id, row.id));
      return tx.$count(bookingCalendarEvents, and(eq(bookingCalendarEvents.connectionId, conn.id), eq(bookingCalendarEvents.externalId, row.externalId)));
    });
    try {
      if (others) await updateClassEvent(conn, row.externalId);
      else await deleteCalendarEvent(conn, row.externalId);
    } catch (err) {
      await noteError(conn, err);
      // The event is still in the calendar. Remembering it keeps the freed time from counting as busy.
      if (!others && booking.status === "cancelled") await db.insert(bookingCalendarEvents).values(row).onConflictDoNothing();
    }
  }
  const { meetingProvider, meetingUrl, meetingExternalId } = booking;
  if (meetingProvider !== "zoom" || !meetingUrl || !meetingExternalId || meetingExternalId === "pending") return;
  const others = await takeTurns<number>(booking.serviceId, async (tx) => {
    await tx.update(bookings).set({ meetingUrl: null, meetingExternalId: null }).where(eq(bookings.id, booking.id));
    return tx.$count(bookings, and(eq(bookings.businessId, booking.businessId), eq(bookings.meetingUrl, meetingUrl), ne(bookings.status, "cancelled")));
  });
  if (others) return;
  const zoom = await db.query.integrationConnections.findFirst({
    where: and(eq(integrationConnections.businessId, booking.businessId), eq(integrationConnections.provider, "zoom")),
  });
  if (!zoom) return;
  try {
    await deleteZoomMeeting(zoom, meetingExternalId);
  } catch (err) {
    await noteError(zoom, err);
  }
}

/** Confirmed upcoming bookings whose sync didn't finish: tried again by the reminders job. */
export async function retryIntegrationSync(now = new Date()): Promise<number> {
  const due = await db
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .where(
      and(
        isNull(businesses.suspendedAt),
        eq(bookings.status, "confirmed"),
        isNull(bookings.integrationsSyncedAt),
        gt(bookings.endAt, now),
        lt(bookings.createdAt, new Date(now.getTime() - 2 * 60_000)),
      ),
    )
    .limit(50);
  for (const { id } of due) {
    try {
      await syncBooking(id, now);
    } catch (err) {
      console.error("[integrations] retry failed", id, err);
    }
  }
  return due.length;
}

async function used(c: IntegrationConnection) {
  await db.update(integrationConnections).set({ lastUsedAt: new Date(), lastError: null }).where(eq(integrationConnections.id, c.id));
}

async function syncEvent(
  booking: { id: string; businessId: string },
  key: string,
  result: "ok" | "failed",
  err?: unknown,
  provider?: string,
) {
  await recordEventSafe({
    key,
    category: "booking",
    businessId: booking.businessId,
    actor: { type: "worker", id: "integrations" },
    target: { type: "booking", id: booking.id },
    channel: "job",
    result,
    reasonCode: err instanceof IntegrationError ? err.code : err ? "error" : null,
    metadata: provider ? { provider } : {},
  });
}

/** Connections for the Integrations page (no tokens). */
export async function connectionsFor(businessId: string) {
  return db
    .select({
      id: integrationConnections.id,
      provider: integrationConnections.provider,
      staffId: integrationConnections.staffId,
      accountLabel: integrationConnections.accountLabel,
      settings: integrationConnections.settings,
      status: integrationConnections.status,
      lastError: integrationConnections.lastError,
      lastUsedAt: integrationConnections.lastUsedAt,
      createdAt: integrationConnections.createdAt,
    })
    .from(integrationConnections)
    .where(eq(integrationConnections.businessId, businessId))
    .orderBy(integrationConnections.createdAt);
}
