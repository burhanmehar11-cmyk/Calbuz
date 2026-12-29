import "server-only";
import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, lt } from "drizzle-orm";
import { db } from "@/db";
import { bookings, businesses, clients, members, services, staff, users, waitlistEntries, type Business, type Member, type Service, type WaitlistEntry } from "@/db/schema";
import { effectiveBusiness, hasPro } from "@/lib/access";
import { computeAvailability } from "@/lib/availability";
import { durationChoices } from "@/lib/booking-options";
import { extrasMinutes, extrasOf, extrasText, pickExtras } from "@/lib/extras";
import { randomToken } from "@/lib/password";
import { addDaysToKey, dateKeyInZone, diffDays, formatDate } from "@/lib/time";
import type { ShellRow } from "@/lib/email-shell";
import { msg, type T } from "@/lib/i18n";
import { compare, mayTell, onTheirDays, suitable, wishLabel, type Told, type Wish } from "@/lib/waitlist";
import { recordEventSafe } from "./activity";
import { loadAvailabilityInput } from "./availability";
import { clientLayout, sendMail } from "./email";
import { emailWords } from "./email-language";
import { forgetBusyTimes } from "./integrations/sync";
import { clientUrl } from "./messages";
import { notify } from "./notifications";

/**
 * The waiting list (Pro, per service). When nothing suits, a client leaves their days and gets an email when a time
 * opens. Everyone it suits hears at once and books it themselves: nothing is held for anyone, because our timed job
 * runs once a day, so an offer that runs out after an hour couldn't pass to the next person.
 *
 * checkWaitlist looks for times that have opened. It runs after a booking is made, moved or cancelled, after the
 * owner changes hours, days off, services or people, and once a day for what changed in a connected calendar.
 */

/** Requests one person can have open with a business, and requests one visitor can make in an hour. */
const OPEN_PER_EMAIL = 5;
const JOINS_PER_HOUR = 10;
/** Days to look at in one go. */
const LONGEST_RANGE = 62;
/** Kept for the owner's list, then deleted with the person's details. */
const KEEP_DAYS = 60;

export const waitlistOn = (business: Business, service: Pick<Service, "waitlist">) => hasPro(business) && service.waitlist;

const DAY = 86_400_000;
const dayAfter = (day: string) => addDaysToKey(day, 1);

/** Open starts of a service on these days, with a spare day each side for clients in other time zones. */
async function openStarts(
  business: Business,
  service: Service,
  q: { from: string; to: string } & Pick<WaitlistEntry, "staffId" | "durationMinutes" | "extras">,
  now: Date,
): Promise<string[]> {
  const today = dateKeyInZone(now, business.timezone);
  const from = addDaysToKey(q.from, -1) > today ? addDaysToKey(q.from, -1) : today;
  const days = Math.min(diffDays(from, dayAfter(q.to)) + 1, LONGEST_RANGE + 2);
  if (days < 1) return [];
  // The length and extras they chose may have been taken off the service since.
  const length = q.durationMinutes && durationChoices(service, business).includes(q.durationMinutes) ? q.durationMinutes : service.durationMinutes;
  const extras = pickExtras(extrasOf(service, business), q.extras) ?? [];
  const input = await loadAvailabilityInput(db, business, service, from, days, now, q.staffId, { durationMinutes: length + extrasMinutes(extras) });
  return computeAvailability(input).flatMap((d) => d.slots.map((s) => s.start));
}

export type WaitlistRequest = Wish & {
  staffId: string | null;
  durationMinutes: number | null;
  extras: string | null;
  name: string;
  email: string;
  phone: string | null;
  member: Member | null;
  /** They saw the times that are open now and want to hear of others. */
  anyway: boolean;
  visitor: string;
  /** The language of the page they asked on. */
  language: string | null;
};

export type JoinResult = { ok: true; entry: WaitlistEntry; already: boolean } | { ok: false; error: string } | { ok: false; open: string[] };

/** Adds someone to a service's list, or answers with the times that suit them and are open now. */
export async function joinWaitlist(business: Business, service: Service, r: WaitlistRequest, now = new Date()): Promise<JoinResult> {
  if (!waitlistOn(business, service)) return { ok: false, error: "This waiting list is closed." };
  const last = addDaysToKey(dateKeyInZone(now, business.timezone), service.bookingWindowDays ?? business.bookingWindowDays);
  if (r.startAt ? r.startAt <= now : r.toDate < dateKeyInZone(now, r.timezone)) return { ok: false, error: "Please choose a day that’s still to come." };
  if (r.toDate < r.fromDate) return { ok: false, error: "The last day is before the first one." };
  // A day's grace: the visitor's calendar can be a day ahead of the business's.
  if (r.fromDate > dayAfter(last)) return { ok: false, error: `Bookings are open until ${formatDate(new Date(`${last}T12:00:00Z`), "UTC")}. Please choose an earlier day.` };
  if (diffDays(r.fromDate, r.toDate) > LONGEST_RANGE) return { ok: false, error: "Please choose up to two months at a time." };

  const open = suitable(r, await openStarts(business, service, { ...r, from: r.fromDate, to: r.toDate }, now));
  if (open.length && !(r.anyway && !r.startAt)) return { ok: false, open: open.slice(0, 12) };

  const theirs = await db.query.waitlistEntries.findMany({
    where: and(eq(waitlistEntries.businessId, business.id), eq(waitlistEntries.email, r.email), eq(waitlistEntries.status, "waiting")),
  });
  const same = theirs.find(
    (e) => e.serviceId === service.id && e.staffId === r.staffId && e.fromDate === r.fromDate && e.toDate === r.toDate
      && e.partOfDay === r.partOfDay && e.timezone === r.timezone && e.durationMinutes === r.durationMinutes && e.extras === r.extras
      && (e.startAt?.getTime() ?? 0) === (r.startAt?.getTime() ?? 0),
  );
  if (same) return { ok: true, entry: same, already: true };
  if (theirs.length >= OPEN_PER_EMAIL) return { ok: false, error: "You have several open requests here already. Leave one from its email first." };
  const lately = await db.$count(waitlistEntries, and(eq(waitlistEntries.visitor, r.visitor), gt(waitlistEntries.createdAt, new Date(now.getTime() - 3_600_000))));
  if (lately >= JOINS_PER_HOUR) return { ok: false, error: "That’s a lot of requests in one hour. Please try again later." };

  const [entry] = await db
    .insert(waitlistEntries)
    .values({
      businessId: business.id,
      serviceId: service.id,
      staffId: r.staffId,
      memberId: r.member?.id ?? null,
      name: r.name,
      email: r.email,
      phone: r.phone,
      durationMinutes: r.durationMinutes,
      extras: r.extras,
      fromDate: r.fromDate,
      toDate: r.toDate,
      partOfDay: r.partOfDay,
      timezone: r.timezone,
      startAt: r.startAt,
      token: randomToken(24),
      visitor: r.visitor,
      language: r.language,
      // Seen on the page just now, not by email: they don't count toward the limit on emails.
      told: open.map((start) => ({ start, at: new Date(0).toISOString() })),
      createdAt: now,
    })
    .returning();
  return { ok: true, entry, already: false };
}

/** Tells the client and the owner about a new request. Runs after the answer. */
export async function afterJoin(entryId: string) {
  const data = await waitlistById(entryId);
  if (!data) return;
  const { entry, business, service } = data;
  await notify({
    businessId: business.id,
    kind: "waitlist.joined",
    title: `${entry.name} joined your waiting list`,
    body: `${service.name} · ${wishLabel(entry)}`,
    href: "/app/waitlist",
  });
  await recordEventSafe({ key: "waitlist.joined", category: "booking", businessId: business.id, actor: { type: "client" }, target: { type: "waitlist", id: entry.id }, channel: "web", result: "ok" });
  try {
    await sendJoinedEmail(data);
  } catch (err) {
    console.error("[waitlist] confirmation failed", entryId, err);
  }
}

/* ---------- Reading ---------- */

export type WaitlistData = { entry: WaitlistEntry; business: Business; service: Service; person: string | null; member: Member | null };

async function loaded(entry: WaitlistEntry | undefined): Promise<WaitlistData | null> {
  if (!entry) return null;
  const [business, service, person, member] = await Promise.all([
    db.query.businesses.findFirst({ where: eq(businesses.id, entry.businessId) }),
    db.query.services.findFirst({ where: eq(services.id, entry.serviceId) }),
    entry.staffId ? db.query.staff.findFirst({ where: eq(staff.id, entry.staffId), columns: { name: true } }) : null,
    entry.memberId ? db.query.members.findFirst({ where: eq(members.id, entry.memberId) }) : null,
  ]);
  if (!business || business.suspendedAt || !service) return null;
  return { entry, business: effectiveBusiness(business), service, person: person?.name ?? null, member: member ?? null };
}

const waitlistById = async (id: string) => loaded(await db.query.waitlistEntries.findFirst({ where: eq(waitlistEntries.id, id) }));

/** The request behind a client's private link, /w/<token>. */
export async function waitlistByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  return loaded(await db.query.waitlistEntries.findFirst({ where: eq(waitlistEntries.token, token) }));
}

/** Can this service still be booked by them, and is its list still on? */
const stillOffered = ({ entry, business, service, member }: Pick<WaitlistData, "entry" | "business" | "service" | "member">) =>
  waitlistOn(business, service) && service.active && (service.membersOnly || entry.memberId ? !!member?.active : true);

/** Times that suit them and are open right now. */
export async function openFor(data: WaitlistData, now = new Date()): Promise<string[]> {
  const { entry, business, service } = data;
  if (entry.status !== "waiting" || !stillOffered(data)) return [];
  const open = await openStarts(business, service, { ...entry, from: entry.fromDate, to: entry.toDate }, now);
  return suitable(entry, open);
}

/** The booking page with this time chosen and their name and email filled in. */
/** What they want added to the service, in words; "" when nothing, or when the service stopped offering it. */
export const wishedExtras = (entry: Pick<WaitlistEntry, "extras">, service: Pick<Service, "extras" | "kind">, business: Pick<Business, "plan" | "trialEndsAt">) =>
  extrasText(pickExtras(extrasOf(service, business), entry.extras) ?? []);

export function bookLink({ entry, business, service, member }: WaitlistData, start: string): string {
  const q = new URLSearchParams({ start });
  if (entry.staffId) q.set("staff", entry.staffId);
  if (entry.durationMinutes && entry.durationMinutes !== service.durationMinutes) q.set("len", String(entry.durationMinutes));
  if (entry.extras) q.set("x", entry.extras);
  if (member) q.set("m", member.linkToken);
  else {
    q.set("name", entry.name);
    q.set("email", entry.email);
  }
  return clientUrl(business, `/${business.slug}/${service.slug}?${q}`);
}

/* ---------- Leaving ---------- */

/** Ends a request at the client's or the owner's word, and forgets who it was. */
export async function closeRequest(where: { token: string } | { id: string; businessId: string }, status: "left" | "removed"): Promise<boolean> {
  const rows = await db
    .update(waitlistEntries)
    .set({ status, name: "", email: "", phone: null, visitor: null, memberId: null, told: [] })
    .where(
      and(
        "token" in where ? eq(waitlistEntries.token, where.token) : and(eq(waitlistEntries.id, where.id), eq(waitlistEntries.businessId, where.businessId)),
        eq(waitlistEntries.status, "waiting"),
      ),
    )
    .returning({ id: waitlistEntries.id });
  return rows.length > 0;
}

/* ---------- When times open ---------- */

const anyoneWaiting = async (businessId: string) =>
  !!(await db.query.waitlistEntries.findFirst({
    where: and(eq(waitlistEntries.businessId, businessId), eq(waitlistEntries.status, "waiting")),
    columns: { id: true },
  }));

/**
 * Emails people about times that have opened since they last heard. A time that closes again is remembered, so they
 * hear of it once more if it reopens. Safe to run twice at once: each email is claimed first.
 */
export async function checkWaitlist(businessId: string, now = new Date()): Promise<number> {
  if (!(await anyoneWaiting(businessId))) return 0;
  const found = await db.query.businesses.findFirst({ where: eq(businesses.id, businessId) });
  if (!found || found.suspendedAt) return 0;
  const business = effectiveBusiness(found);
  if (!hasPro(business)) return 0;
  const waiting = await db.query.waitlistEntries.findMany({
    where: and(eq(waitlistEntries.businessId, businessId), eq(waitlistEntries.status, "waiting"), gte(waitlistEntries.toDate, addDaysToKey(dateKeyInZone(now, "UTC"), -1))),
    orderBy: [asc(waitlistEntries.createdAt)],
  });
  if (!waiting.length) return 0;
  const offered = await db.query.services.findMany({ where: inArray(services.id, [...new Set(waiting.map((e) => e.serviceId))]) });
  // What we remember of connected calendars can still hold the booking that was just cancelled.
  await forgetBusyTimes(businessId);

  // People who want the same service, person and length share one look at the calendar.
  const groups = new Map<string, WaitlistEntry[]>();
  for (const e of waiting) {
    const key = [e.serviceId, e.staffId, e.durationMinutes, e.extras].join();
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  let sent = 0;
  for (const group of groups.values()) {
    const service = offered.find((s) => s.id === group[0].serviceId);
    if (!service || !service.active || !waitlistOn(business, service)) continue;
    const from = group.map((e) => e.fromDate).sort()[0];
    const to = group.map((e) => e.toDate).sort().at(-1)!;
    const open: string[] = [];
    for (let day = from > dateKeyInZone(now, "UTC") ? from : addDaysToKey(dateKeyInZone(now, "UTC"), -1); day <= to; day = addDaysToKey(day, LONGEST_RANGE)) {
      const end = addDaysToKey(day, LONGEST_RANGE - 1);
      open.push(...(await openStarts(business, service, { ...group[0], from: day, to: end < to ? end : to }, now)));
    }
    for (const e of group) {
      try {
        if (await tell(e, open, now)) sent++;
      } catch (err) {
        console.error("[waitlist] notice failed", e.id, err);
      }
    }
  }
  return sent;
}

/** Tells one person about times that are new to them. */
async function tell(first: WaitlistEntry, open: string[], now: Date): Promise<boolean> {
  let entry: WaitlistEntry | undefined = first;
  for (let tries = 0; entry?.status === "waiting" && tries < 3; tries++) {
    const { fresh, told } = compare(entry, open, now);
    // Loaded before the claim: a member who has left, or a service just hidden, hears nothing and misses nothing.
    const data = fresh.length > 0 && mayTell(told, now) ? await loaded(entry) : null;
    const go = !!data && stillOffered(data);
    if (!go && JSON.stringify(told) === JSON.stringify(entry.told)) return false;
    const at = now.toISOString();
    const next: Told[] = go ? [...told.filter((t) => !fresh.includes(t.start)), ...fresh.map((start) => ({ start, at }))] : told;
    const [claimed] = await db
      .update(waitlistEntries)
      .set({ told: next, ...(go ? { toldAt: now, toldCount: entry.toldCount + 1 } : {}) })
      // Only if nobody changed it since we read it: two runs can't both send.
      .where(and(eq(waitlistEntries.id, entry.id), eq(waitlistEntries.status, "waiting"), eq(waitlistEntries.told, entry.told)))
      .returning();
    if (claimed) {
      if (!go) return false;
      try {
        await sendOpenEmail({ ...data, entry: claimed }, fresh);
        return true;
      } catch (err) {
        // Not sent: the next run tries again.
        await db
          .update(waitlistEntries)
          .set({ told, toldAt: entry.toldAt, toldCount: entry.toldCount })
          .where(and(eq(waitlistEntries.id, entry.id), eq(waitlistEntries.told, next)));
        throw err;
      }
    }
    entry = await db.query.waitlistEntries.findFirst({ where: eq(waitlistEntries.id, first.id) });
  }
  return false;
}

/** After a booking is made, moved or cancelled: someone may have what they were waiting for, or a time may be open again. */
export async function waitlistAfterBooking(bookingId: string) {
  try {
    const booking = await db.query.bookings.findFirst({ where: eq(bookings.id, bookingId) });
    if (!booking || !(await anyoneWaiting(booking.businessId))) return;
    if (booking.status !== "cancelled") {
      const client = await db.query.clients.findFirst({ where: eq(clients.id, booking.clientId), columns: { email: true, phone: true } });
      const theirs = await db.query.waitlistEntries.findMany({
        where: and(eq(waitlistEntries.businessId, booking.businessId), eq(waitlistEntries.serviceId, booking.serviceId), eq(waitlistEntries.status, "waiting")),
      });
      const got = theirs.filter(
        (e) => onTheirDays(e, booking.startAt) && ((client?.email && client.email.toLowerCase() === e.email) || (client?.phone && client.phone === e.phone)),
      );
      if (got.length) {
        await db
          .update(waitlistEntries)
          .set({ status: "booked", bookingId: booking.id })
          .where(and(inArray(waitlistEntries.id, got.map((e) => e.id)), eq(waitlistEntries.status, "waiting")));
      }
    }
    await checkWaitlist(booking.businessId);
  } catch (err) {
    console.error("[waitlist] check failed", bookingId, err);
  }
}

/** The owner booked someone in from the list. */
export async function gotBooking(businessId: string, entryId: string, bookingId: string) {
  await db
    .update(waitlistEntries)
    .set({ status: "booked", bookingId })
    .where(and(eq(waitlistEntries.id, entryId), eq(waitlistEntries.businessId, businessId), eq(waitlistEntries.status, "waiting")));
}

/** For the owner's changes to hours, days off, services and people. Never throws. */
export async function checkWaitlistSafe(businessId: string) {
  try {
    await checkWaitlist(businessId);
  } catch (err) {
    console.error("[waitlist] check failed", businessId, err);
  }
}

/** Once a day: requests whose days are over end, old ones go, and every list is checked. */
export async function runWaitlists(now = new Date()) {
  const yesterday = addDaysToKey(dateKeyInZone(now, "UTC"), -1);
  const ended = await db
    .update(waitlistEntries)
    .set({ status: "expired" })
    .where(and(eq(waitlistEntries.status, "waiting"), lt(waitlistEntries.toDate, yesterday)))
    .returning({ id: waitlistEntries.id });
  const deleted = await db
    .delete(waitlistEntries)
    .where(lt(waitlistEntries.toDate, addDaysToKey(dateKeyInZone(now, "UTC"), -KEEP_DAYS)))
    .returning({ id: waitlistEntries.id });
  await db.update(waitlistEntries).set({ visitor: null }).where(and(isNotNull(waitlistEntries.visitor), lt(waitlistEntries.createdAt, new Date(now.getTime() - DAY))));
  const lists = await db.selectDistinct({ id: waitlistEntries.businessId }).from(waitlistEntries).where(eq(waitlistEntries.status, "waiting"));
  let sent = 0;
  let failed = 0;
  for (const { id } of lists) {
    try {
      sent += await checkWaitlist(id, now);
    } catch (err) {
      failed++;
      console.error("[waitlist] daily check failed", id, err);
    }
  }
  return { lists: lists.length, sent, failed, ended: ended.length, deleted: deleted.length };
}

/* ---------- For the owner ---------- */

export async function waitlistFor(businessId: string, now = new Date()) {
  const [rows, [booked]] = await Promise.all([
    db
      .select({ entry: waitlistEntries, service: { id: services.id, name: services.name, color: services.color, waitlist: services.waitlist, active: services.active, extras: services.extras, kind: services.kind }, person: staff.name })
      .from(waitlistEntries)
      .innerJoin(services, eq(services.id, waitlistEntries.serviceId))
      .leftJoin(staff, eq(staff.id, waitlistEntries.staffId))
      .where(and(eq(waitlistEntries.businessId, businessId), eq(waitlistEntries.status, "waiting"), gte(waitlistEntries.toDate, addDaysToKey(dateKeyInZone(now, "UTC"), -1))))
      .orderBy(asc(waitlistEntries.fromDate), asc(waitlistEntries.createdAt))
      .limit(500),
    db
      .select({ n: count() })
      .from(waitlistEntries)
      .where(and(eq(waitlistEntries.businessId, businessId), eq(waitlistEntries.status, "booked"), gt(waitlistEntries.createdAt, new Date(now.getTime() - 90 * DAY)))),
  ]);
  return { rows, booked: booked?.n ?? 0 };
}

/** One waiting request, to fill in the front desk's booking form. */
export const waitlistRequest = async (businessId: string, id: string) =>
  /^[0-9a-f-]{36}$/i.test(id)
    ? ((await db.query.waitlistEntries.findFirst({ where: and(eq(waitlistEntries.id, id), eq(waitlistEntries.businessId, businessId), eq(waitlistEntries.status, "waiting")) })) ?? null)
    : null;

/** Everything on the list, for the owner's data export. */
export const waitlistRows = (businessId: string) =>
  db
    .select({ entry: waitlistEntries, service: { name: services.name, extras: services.extras, kind: services.kind }, person: staff.name })
    .from(waitlistEntries)
    .innerJoin(services, eq(services.id, waitlistEntries.serviceId))
    .leftJoin(staff, eq(staff.id, waitlistEntries.staffId))
    .where(and(eq(waitlistEntries.businessId, businessId), inArray(waitlistEntries.status, ["waiting", "booked", "expired"])))
    .orderBy(desc(waitlistEntries.createdAt));

/* ---------- Emails ---------- */

const ownerReplyTo = async (business: Business) => (await db.query.users.findFirst({ where: eq(users.id, business.ownerId), columns: { email: true } }))?.email;
const zoneName = (zone: string) => zone.replace(/_/g, " ");
const when = (start: string, zone: string, t: T) => `${t.date(new Date(start), zone)}${t.comma}${t.time(new Date(start), zone)}`;
const footerFor = (business: Business, t: T) => t("You're getting this because you joined the waiting list of {name}.", { name: business.name });

function wishRows({ entry, business, service, person }: WaitlistData, t: T): ShellRow[] {
  const extras = wishedExtras(entry, service, business);
  const rows: ShellRow[] = [[t("Service"), service.name]];
  if (extras) rows.push([t("Extras"), extras]);
  if (person) rows.push([t("With"), person]);
  return rows;
}

async function sendJoinedEmail(data: WaitlistData) {
  const { entry, business, service } = data;
  const t = emailWords(business, entry.language);
  const { html, text } = clientLayout(business, {
    t,
    heading: t("You're on the waiting list"),
    badge: { label: t("Waiting list"), tone: "info" },
    paragraphs: [
      entry.startAt
        ? t("This class is full. We'll email you as soon as a place opens. Places go to whoever books first, so be quick when you hear from us.")
        : t("We'll email you as soon as a time opens on your days. Times go to whoever books first, so be quick when you hear from us."),
    ],
    rows: [...wishRows(data, t), [entry.startAt ? t("Class") : t("Your days"), `${wishLabel(entry, t)}\n(${t("{zone} time", { zone: zoneName(entry.timezone) })})`]],
    button: { label: t("See or cancel your request"), url: clientUrl(business, `/w/${entry.token}`) },
    footer: footerFor(business, t),
  });
  await sendMail({ businessId: business.id, toClient: true, to: entry.email, replyTo: await ownerReplyTo(business), subject: t("You're on the waiting list: {service}", { service: service.name }), html, text });
}

const MOST_LISTED = 6;

async function sendOpenEmail(data: WaitlistData, starts: string[]) {
  const { entry, business, service } = data;
  const t = emailWords(business, entry.language);
  const zone = entry.timezone;
  const page = clientUrl(business, `/w/${entry.token}`);
  const [one] = starts;
  const several = starts.length > 1;
  const listed = starts.slice(0, MOST_LISTED).map((s) => when(s, zone, t));
  if (starts.length > MOST_LISTED) listed.push(t("and {n} more", { n: starts.length - MOST_LISTED }));
  const { html, text } = clientLayout(business, {
    t,
    heading: entry.startAt ? t("A place opened up") : several ? t("New times opened up") : t("A time opened up"),
    badge: { label: t("Waiting list"), tone: "good" },
    paragraphs: [
      t(
        entry.startAt
          ? msg("Good news: {name} has a free place in the class.")
          : several
            ? msg("Good news: {name} has new times on your days.")
            : msg("Good news: {name} has a new time on your days."),
        { name: business.name },
      ),
    ],
    rows: [...wishRows(data, t), [several ? t("Open now") : t("When"), `${listed.join("\n")}\n(${t("{zone} time", { zone: zoneName(zone) })})`]],
    button: several ? { label: t("Choose a time"), url: page } : { label: t("Book this time"), url: bookLink(data, one) },
    note: t("Others may have been told too, and it goes to whoever books first. Don't need it any more?"),
    noteLink: { label: t("Leave the waiting list"), url: page },
    footer: footerFor(business, t),
  });
  const at = { service: service.name, when: when(one, zone, t) };
  await sendMail({
    businessId: business.id,
    toClient: true,
    to: entry.email,
    replyTo: await ownerReplyTo(business),
    subject: several ? t("New times for {service}", at) : entry.startAt ? t("A place opened: {service}, {when}", at) : t("A time opened: {service}, {when}", at),
    html,
    text,
  });
  await recordEventSafe({ key: "messaging.waitlist_email", category: "messaging", businessId: business.id, actor: { type: "worker", id: "mailer" }, target: { type: "waitlist", id: entry.id }, channel: "email", result: "ok", metadata: { times: starts.length } });
}
