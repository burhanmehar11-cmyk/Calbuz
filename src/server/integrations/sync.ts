import { enabledConnections } from "@/lib/access";
import "server-only";
import { and, eq, gt, inArray, isNotNull, isNull, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  bookingCalendarEvents,
  bookingHosts,
  bookings,
  businesses,
  clients,
  integrationConnections,
  services,
  staff,
  type IntegrationConnection, type Business,
} from "@/db/schema";
import type { BusyBlock } from "@/lib/availability";
import { recordEventSafe } from "../activity";
import { appUrl } from "../messages";
import { busyTimes, createCalendarEvent, createZoomMeeting, deleteCalendarEvent, deleteZoomMeeting } from "./apis";
import { IntegrationError } from "./oauth";

const CALENDARS = ["google_calendar", "outlook_calendar"] as const;
const BUSY_CACHE_MS = 60_000;

/* ---------- Busy times for the slot engine ---------- */

const busyCache = new Map<string, { at: number; blocks: { start: Date; end: Date }[] }>();

/**
 * Busy times from the business's connected calendars between two instants.
 * Cached a minute per calendar and range. A calendar that can't be read is
 * skipped (bookings stay open) and its error shows in Integrations.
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
  const out: BusyBlock[] = [];
  await Promise.all(
    enabledConnections(business, conns)
      .filter((c) => c.status === "active" && c.settings.checkConflicts !== false)
      .map(async (c) => {
        const key = `${c.id}:${from.toISOString()}:${to.toISOString()}`;
        let hit = busyCache.get(key);
        if (!hit || Date.now() - hit.at > BUSY_CACHE_MS) {
          try {
            hit = { at: Date.now(), blocks: await busyTimes(c, from, to) };
            busyCache.set(key, hit);
            if (busyCache.size > 500) busyCache.delete(busyCache.keys().next().value!);
          } catch (err) {
            await noteError(c, err);
            return;
          }
        }
        for (const b of hit.blocks) out.push({ staffId: c.staffId, allResources: c.staffId === null, start: b.start, end: b.end });
      }),
  );
  return out;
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

/**
 * For a confirmed booking: the Zoom meeting (Zoom services), and an event in
 * each connected calendar that covers this person (with a Meet link for
 * Google Meet services that have no fixed link). Safe to call again: each
 * step is claimed first and skipped once done. Marks the booking synced
 * when nothing is left to do; the reminders job retries the rest.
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
  // Meeting poll: everyone booked at the chosen time shares one video meeting.
  if (booking.source === "poll" && !booking.meetingProvider) {
    const sibling = await pollSibling(booking);
    if (sibling) {
      await db
        .update(bookings)
        .set({ meetingProvider: sibling.meetingProvider, meetingUrl: sibling.meetingUrl, meetingExternalId: null })
        .where(and(eq(bookings.id, booking.id), isNull(bookings.meetingProvider)));
      booking.meetingProvider = sibling.meetingProvider;
      booking.meetingUrl = sibling.meetingUrl;
    }
  }
  // A collective booking goes on every host's calendar.
  const hostIds = new Set<string | null>([
    booking.staffId,
    ...(await db.select({ id: bookingHosts.staffId }).from(bookingHosts).where(eq(bookingHosts.bookingId, booking.id))).map((h) => h.id),
  ]);
  const accounts = await db
    .select()
    .from(integrationConnections)
    .where(eq(integrationConnections.businessId, business.id));
  const conns = enabledConnections(business, accounts).filter((c) => c.status === "active");
  let failed = false;
  let meetingUrl = booking.meetingUrl;

  // Zoom meeting: claim the slot first so two runs can't both make one.
  const zoom = conns.find((c) => c.provider === "zoom");
  if (service.locationKind === "zoom" && zoom && !booking.meetingProvider) {
    const [claimed] = await db
      .update(bookings)
      .set({ meetingProvider: "zoom", meetingExternalId: "pending" })
      .where(and(eq(bookings.id, booking.id), isNull(bookings.meetingProvider)))
      .returning({ id: bookings.id });
    if (claimed) {
      try {
        const m = await createZoomMeeting(zoom, {
          topic: `${service.name}: ${client.name} with ${person?.name ?? business.name}`,
          start: booking.startAt,
          minutes: service.durationMinutes,
        });
        meetingUrl = m.joinUrl;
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

  // Calendar events for whoever's calendar covers this booking.
  // Meet links come with a Google Calendar event, Teams links with an Outlook one.
  const meetKind = service.locationKind === "google_meet" || service.locationKind === "teams" ? service.locationKind : null;
  const meetCalendar = meetKind === "teams" ? "outlook_calendar" : "google_calendar";
  const wantMeet = !!meetKind && !service.locationDetail && !booking.meetingProvider;
  const calendars = conns.filter(
    (c) =>
      (CALENDARS as readonly string[]).includes(c.provider) &&
      c.settings.addEvents !== false &&
      (c.staffId === null || hostIds.has(c.staffId)),
  );
  let meetAsked = false;
  for (const c of calendars) {
    const [claimed] = await db
      .insert(bookingCalendarEvents)
      .values({ bookingId: booking.id, connectionId: c.id, externalId: "pending" })
      .onConflictDoNothing()
      .returning({ id: bookingCalendarEvents.id });
    if (!claimed) continue; // done already, or another run has it
    const withMeet = wantMeet && !meetAsked && c.provider === meetCalendar;
    if (withMeet) meetAsked = true;
    try {
      const lines = [
        `Client: ${client.name}`,
        client.phone ? `Phone: ${client.phone}` : null,
        client.email ? `Email: ${client.email}` : null,
        person ? `With: ${person.name}` : null,
        `Booking #${booking.code}`,
        `Open in CalBuz: ${appUrl(`/app/bookings`)}`,
      ];
      const ev = await createCalendarEvent(c, {
        title: `${service.name}: ${client.name}`,
        description: lines.filter(Boolean).join("\n"),
        start: booking.startAt,
        end: booking.endAt,
        location: meetingUrl ?? business.address ?? service.locationDetail,
        withMeet,
      });
      await db.update(bookingCalendarEvents).set({ externalId: ev.id }).where(eq(bookingCalendarEvents.id, claimed.id));
      if (ev.meetUrl) {
        meetingUrl = ev.meetUrl;
        await db
          .update(bookings)
          .set({ meetingProvider: meetKind ?? "google_meet", meetingUrl: ev.meetUrl, meetingExternalId: ev.id })
          .where(and(eq(bookings.id, booking.id), isNull(bookings.meetingProvider)));
      }
      await used(c);
    } catch (err) {
      failed = true;
      await db.delete(bookingCalendarEvents).where(eq(bookingCalendarEvents.id, claimed.id));
      await noteError(c, err);
      await syncEvent(booking, "integration.event_failed", "failed", err, c.provider);
    }
  }

  if (!failed) {
    await db.update(bookings).set({ integrationsSyncedAt: now }).where(eq(bookings.id, booking.id));
    if (calendars.length || (service.locationKind === "zoom" && zoom)) await syncEvent(booking, "integration.booking_synced", "ok");
  }
}

/** Another live booking from the same meeting poll that already has the video link. */
async function pollSibling(booking: typeof bookings.$inferSelect) {
  return db.query.bookings.findFirst({
    where: and(
      eq(bookings.businessId, booking.businessId),
      eq(bookings.serviceId, booking.serviceId),
      eq(bookings.startAt, booking.startAt),
      eq(bookings.source, "poll"),
      ne(bookings.id, booking.id),
      ne(bookings.status, "cancelled"),
      isNotNull(bookings.meetingUrl),
      isNotNull(bookings.meetingProvider),
    ),
    columns: { meetingProvider: true, meetingUrl: true },
  });
}

/** After a cancellation: remove its calendar events and Zoom meeting. */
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
    try {
      await deleteCalendarEvent(conn, row.externalId);
      await db.delete(bookingCalendarEvents).where(eq(bookingCalendarEvents.id, row.id));
    } catch (err) {
      await noteError(conn, err);
    }
  }
  // A poll meeting others still use stays.
  const shared = booking.source === "poll" && (await pollSibling(booking));
  if (!shared && booking.meetingProvider === "zoom" && booking.meetingExternalId && booking.meetingExternalId !== "pending") {
    const zoom = await db.query.integrationConnections.findFirst({
      where: and(eq(integrationConnections.businessId, booking.businessId), eq(integrationConnections.provider, "zoom")),
    });
    if (zoom) {
      try {
        await deleteZoomMeeting(zoom, booking.meetingExternalId);
        await db.update(bookings).set({ meetingUrl: null, meetingExternalId: null }).where(eq(bookings.id, booking.id));
      } catch (err) {
        await noteError(zoom, err);
      }
    }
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
