import { canInviteGuests } from "./guest-access";
import { guestHoldMessage } from "@/lib/workspace-safety";
import { effectiveBusiness, canOffer, hasTeam, hasPro } from "@/lib/access";
import { fixedMeeting } from "@/lib/meetings";
import "server-only";
import { cache } from "react";
import { recordEventSafe } from "./activity";
import { and, asc, desc, eq, gt, or, isNull, max, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import type { DbLike, Tx } from "@/db/create";
import {
  businesses,
  bookingEmailSends,
  bookingHosts,
  bookings,
  clients,
  services,
  staff,
  singleUseLinks,
  type Booking,
  type Member,
  type Business,
  type Service,
} from "@/db/schema";
import { memberQuote } from "./members";
import { randomUUID } from "node:crypto";
import { discountedPrice, durationChoices, rotateAfter, weeklyStarts } from "@/lib/booking-options";
import { extrasMinutes, extrasOf, extrasPrice, pickExtras } from "@/lib/extras";
import { cleanGiftCode } from "@/lib/gift-cards";
import { MAX_MONEY } from "@/lib/money";
import { bookingTotal } from "@/lib/booking-price";
import { taxFor, withTax } from "@/lib/tax";
import { hasClass, pickResourceForSlot, roomFree } from "@/lib/availability";
import { blockedMessage, clientChange, policyOf } from "@/lib/booking-policy";
import { randomToken } from "@/lib/password";
import { dateKeyInZone } from "@/lib/time";
import { loadAvailabilityInput, staffForService } from "./availability";
import { cardToSpend, giveBack, givesBack, payWithCard } from "./gift-money";
import { issueTicket, recordQueueEvent, touchLineOf } from "./queue";

/** Records a booking-lifecycle event (best effort, never blocks the booking). */
export async function recordBookingEvent(
  booking: Pick<Booking, "id" | "businessId" | "status" | "source" | "paymentStatus">,
  key: string,
  actor: { type: "user" | "client" | "system" | "worker" | "staff"; id?: string | null },
  extra: Record<string, string | number | boolean | null> = {},
  result: "ok" | "failed" | "skipped" = "ok",
  reasonCode?: string,
) {
  await recordEventSafe({
    key,
    category: key.startsWith("booking.payment") ? "billing" : key.startsWith("messaging.") ? "messaging" : "booking",
    businessId: booking.businessId,
    actor,
    target: { type: "booking", id: booking.id },
    channel: actor.type === "worker" ? "job" : "web",
    result,
    reasonCode,
    traceId: `bk_${booking.id.slice(0, 8)}`,
    metadata: { status: booking.status, source: booking.source, payment_status: booking.paymentStatus, ...extra },
  });
}

export class BookingError extends Error {
  constructor(
    public code: "slot_taken" | "invalid" | "not_found",
    message: string,
  ) {
    super(message);
  }
}

export interface NewBookingClient {
  name: string;
  /** E.164, if given */
  phone?: string | null;
  /** lower-cased, if given */
  email?: string | null;
}

function fixedMeet(service: Service) {
  return fixedMeeting(service.locationKind, service.locationDetail) ?? {};
}

/** What a booking at this price comes to with today's tax, as it's saved with it. */
function priced(business: Business, service: Service, price: number) {
  const { total: totalMinor, taxMinor, tax } = withTax(price, taxFor(business, service));
  if (totalMinor > MAX_MONEY) throw new BookingError("invalid", "This is too much for one booking. Please choose less.");
  return { totalMinor, taxMinor, tax };
}

/** What a booking costs in all, how much of it the client owes now and in what state, before any payment. */
export function initialPayment(business: Business, service: Service, price: number, depositMinor: number) {
  const money = priced(business, service, price);
  if (!hasPro(business) || money.totalMinor === 0) return { ...money, paymentStatus: "none" as const, amountDueMinor: 0 };
  if (depositMinor > 0) return { ...money, paymentStatus: "due" as const, amountDueMinor: depositMinor };
  return {
    ...money,
    paymentStatus: business.allowPayAtVisit ? ("pay_at_visit" as const) : ("due" as const),
    amountDueMinor: money.totalMinor,
  };
}

/** Collective bookings: everyone but the lead host (bookings.staffId) is stored as a co-host. */
async function saveCoHosts(tx: Tx, bookingId: string, hostIds: (string | null)[], leadId: string | null) {
  await tx.delete(bookingHosts).where(eq(bookingHosts.bookingId, bookingId));
  const others = hostIds.filter((id): id is string => !!id && id !== leadId);
  if (others.length) await tx.insert(bookingHosts).values(others.map((staffId) => ({ bookingId, staffId })));
}

async function lockBusiness(tx: Tx, businessId: string) {
  // Serializes bookings per business so two clients can't take the same slot.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${businessId}))`);
  const [active] = await tx.select({ id: businesses.id }).from(businesses)
    .where(and(eq(businesses.id, businessId), isNull(businesses.suspendedAt))).for("share");
  if (!active) throw new BookingError("not_found", "This booking page is unavailable.");
}

/**
 * Finds the client by phone, then by email, and fills in what's new.
 * Runs under the business lock, so select-then-insert is safe.
 */
async function upsertClient(tx: Tx, businessId: string, c: NewBookingClient) {
  if (!c.phone && !c.email) throw new BookingError("invalid", "Please give a phone number or email.");
  const byPhone = c.phone
    ? await tx.query.clients.findFirst({ where: and(eq(clients.businessId, businessId), eq(clients.phone, c.phone)) })
    : undefined;
  const byEmail =
    !byPhone && c.email
      ? await tx.query.clients.findFirst({ where: and(eq(clients.businessId, businessId), eq(clients.email, c.email)) })
      : undefined;
  const existing = byPhone ?? byEmail;
  if (existing) {
    const patch: Partial<typeof clients.$inferInsert> = { name: c.name };
    if (c.phone && !existing.phone) patch.phone = c.phone;
    if (c.email && existing.email !== c.email) {
      const taken = await tx.query.clients.findFirst({
        where: and(eq(clients.businessId, businessId), eq(clients.email, c.email)),
      });
      if (!taken) patch.email = c.email;
    }
    const [row] = await tx.update(clients).set(patch).where(eq(clients.id, existing.id)).returning();
    return row;
  }
  const [row] = await tx
    .insert(clients)
    .values({ businessId, name: c.name, phone: c.phone || null, email: c.email || null })
    .returning();
  return row;
}

async function nextCode(tx: Tx, businessId: string) {
  const [row] = await tx
    .select({ value: max(bookings.code) })
    .from(bookings)
    .where(eq(bookings.businessId, businessId));
  return (row?.value ?? 1000) + 1;
}

/** The first booking holds the purchase. Pending and missed sessions also consume credit. */
export async function packageBalance(conn: DbLike, root: Booking) {
  const sessions = await conn.query.bookings.findMany({
    where: and(
      eq(bookings.businessId, root.businessId),
      or(eq(bookings.id, root.id), eq(bookings.packageRootId, root.id)),
      ne(bookings.status, "cancelled"),
    ),
    columns: { startAt: true, manageToken: true, status: true },
    orderBy: (b, { asc }) => asc(b.startAt),
  });
  const remaining = Math.max(0, (root.packageSize ?? 0) - sessions.length);
  const paid = root.paymentStatus === "paid" && root.amountPaidMinor >= root.amountDueMinor;
  return { sessions, remaining, paid, canBook: paid && root.status !== "pending_approval" && remaining > 0 };
}

/** A client books online. Re-checks the slot inside the lock. */
export async function createOnlineBooking(args: {
  business: Business;
  service: Service;
  startIso: string;
  staffId?: string | null;
  client: NewBookingClient;
  answers?: Record<string, string>;
  inviteeTimezone?: string | null;
  /** The language of the page they booked on: their emails come in it too. */
  language?: string | null;
  /** Books through a single-use link; it is spent with this booking. */
  singleUseLinkId?: string | null;
  packageToken?: string;
  count: number;
  coupon?: string;
  reminderConsent: boolean;
  /** Clinic queue: the patient ticked "send me WhatsApp updates". */
  whatsappOptIn?: boolean;
  /** The length the client picked, when the service offers several. */
  durationMinutes?: number;
  /** What they added to the service: "id:2,other:1". */
  extras?: string;
  /** People the client invited (already validated, at most 10). */
  guestEmails?: string[];
  /** Booking through a member's personal link: member perks apply. */
  member?: Member | null;
  /** A gift card's code as typed, and how much of the price the page said it pays. */
  gift?: { code: string; credit: number } | null;
}): Promise<Booking[]> {
  const { business, service } = args;
  const lengths = durationChoices(service, business);
  const length = args.durationMinutes ?? service.durationMinutes;
  if (!lengths.includes(length)) throw new BookingError("invalid", "Please choose one of the lengths offered.");
  const extras = args.packageToken ? [] : pickExtras(extrasOf(service, business), args.extras);
  if (!extras) throw new BookingError("invalid", "One of the extras isn’t offered any more. Please go back and choose again.");
  const minutes = length + extrasMinutes(extras);
  if (!Number.isInteger(args.count) || args.count < 1 || args.count > 4 ||
      (args.count > 1 && (!hasPro(business) || !service.allowRecurring || args.packageToken || args.singleUseLinkId || service.kind === "package"))) {
    throw new BookingError("invalid", "Weekly appointments are unavailable for this link.");
  }
  if (args.member && (args.count > 1 || args.packageToken || args.singleUseLinkId))
    throw new BookingError("invalid", "Member links book one visit at a time.");
  let total = args.coupon && hasPro(business) && !args.packageToken ? discountedPrice(service, args.coupon) : null;
  if (args.coupon && total === null) throw new BookingError("invalid", "That discount code is unavailable.");
  const starts = weeklyStarts(new Date(args.startIso), args.count, business.timezone);
  if (!starts) throw new BookingError("invalid", "The clock changes at this time. Please choose another time.");
  const seriesId = starts.length > 1 ? randomUUID() : null;
  const created = await db.transaction(async (tx) => {
    await lockBusiness(tx, business.id);
    if (args.guestEmails?.length && !(await canInviteGuests(tx, business.id)))
      throw new BookingError("invalid", guestHoldMessage);
    // Recount under the same lock as slot selection, even if two different times were requested.
    let root: Booking | undefined;
    if (args.packageToken) {
      root = await tx.query.bookings.findFirst({
        where: and(eq(bookings.manageToken, args.packageToken), eq(bookings.businessId, business.id), eq(bookings.serviceId, service.id)),
      });
      if (args.singleUseLinkId || !root?.packageSize || !(await packageBalance(tx, root)).canBook) {
        throw new BookingError("invalid", "No paid sessions are available. Check your package.");
      }
    } else if (!canOffer(business, service) || (service.kind === "package" && !service.sessionsCount)) {
      throw new BookingError("invalid", "This service is unavailable.");
    }
    if (args.singleUseLinkId) {
      const link = await tx.query.singleUseLinks.findFirst({
        where: and(eq(singleUseLinks.id, args.singleUseLinkId), isNull(singleUseLinks.usedAt)),
      });
      if (!link) throw new BookingError("invalid", "This link has already been used.");
    }
    // Counted under the business lock, so two quick bookings can't both use the last free one.
    const perk = args.member ? await memberQuote(tx, args.member, service, new Date(args.startIso), business.timezone) : null;
    if (perk?.perk) total = perk.totalMinor;
    // Codes and perks take money off the service. Extras are always charged.
    const cost = (total ?? service.priceMinor) + extrasPrice(extras);
    const now = new Date();
    const clientId = root?.clientId ?? (await upsertClient(tx, business.id, args.client)).id;
    const visits: Booking[] = [];
    for (const start of starts) {
      const input = await loadAvailabilityInput(
        tx,
        business,
        service,
        dateKeyInZone(start, business.timezone),
        1,
        now,
        undefined,
        { durationMinutes: minutes },
      );
      const rotation = business.roundRobin && !args.staffId && input.resources.length > 1;
      if (rotation) {
        const last = await tx.query.bookings.findFirst({
          where: and(eq(bookings.businessId, business.id), eq(bookings.serviceId, service.id), eq(bookings.source, "online")),
          orderBy: desc(bookings.code), columns: { staffId: true },
        });
        input.resources = rotateAfter(input.resources, last?.staffId ?? null);
      }
      const pick = pickResourceForSlot(
        input,
        start.toISOString(),
        args.staffId ?? null,
        rotation ? (business.roundRobinMode === "balanced" ? "balanced" : "rotate") : "least_busy",
      );
      if (!pick.ok) throw new BookingError("slot_taken", seriesId ? `The visit on ${dateKeyInZone(start, business.timezone)} is unavailable. No visits were booked.` : "Someone just took that time. Please choose another.");

      const [booking] = await tx
        .insert(bookings)
        .values({
          businessId: business.id,
          serviceId: service.id,
          ...fixedMeet(service),
          staffId: pick.resourceId,
          clientId, seriesId, discountedTotal: total,
          reminderConsent: args.reminderConsent && !!args.client.phone && business.automaticReminders,
          packageRootId: root?.id,
          packageSize: !root && service.kind === "package" ? service.sessionsCount : null,
          code: await nextCode(tx, business.id),
          manageToken: randomToken(),
          startAt: start,
          endAt: new Date(start.getTime() + minutes * 60_000),
          extras: extras.length ? extras : null,
          status: service.requiresApproval ? "pending_approval" : "confirmed",
          source: "online",
          answers: args.answers ?? null,
          guestEmails: args.guestEmails?.length ? args.guestEmails : null,
          inviteeTimezone: args.inviteeTimezone ?? null,
          language: args.language ?? root?.language ?? null,
          whatsappOptIn: !!args.whatsappOptIn && !!args.client.phone,
          memberId: args.member?.id ?? null,
          memberPerk: perk?.perk ?? null,
          // A session from a package is paid for already; a member's free visit asks for no deposit.
          ...initialPayment(business, service, root ? 0 : cost, root || perk?.perk === "free" ? 0 : service.depositMinor),
        })
        .returning();
      if (input.collective) await saveCoHosts(tx, booking.id, input.resources.map((r) => r.id), booking.staffId);
      visits.push(await issueTicket(tx, booking, business, service));
    }
    if (args.singleUseLinkId) {
      await tx
        .update(singleUseLinks)
        .set({ usedAt: new Date(), bookingId: visits[0].id })
        .where(eq(singleUseLinks.id, args.singleUseLinkId));
    }
    if (!args.gift || root) return visits;
    const card = await cardToSpend(tx, business, cleanGiftCode(args.gift.code), { lock: true, now });
    if ("error" in card) throw new BookingError("invalid", card.error);
    const paid = await payWithCard(tx, card, visits.map((booking) => ({ booking, total: bookingTotal(booking, service) })));
    if (paid.used < args.gift.credit) throw new BookingError("invalid", "There’s less on this gift card than a moment ago. Please check it again.");
    return paid.bookings;
  });
  for (const visit of created) {
    await recordBookingEvent(visit, "booking.created", { type: "client", id: visit.clientId }, {
      service_kind: service.kind,
      one_time_link: !!args.singleUseLinkId,
      member_perk: visit.memberPerk ?? null,
      extras: extras.length,
      gift_minor: visit.giftMinor,
      needs_approval: service.requiresApproval,
    });
    if (visit.queueTicket) await recordQueueEvent(visit, "queue.ticket_issued", null, { ticket: visit.queueTicket, source: "online" });
  }
  return created;
}

/**
 * The owner books a walk-in or phone client. Opening hours and notice don't
 * apply (the owner decides), but double-booking a staff member is refused.
 */
export async function createFrontDeskBooking(args: {
  business: Business;
  service: Service;
  start: Date;
  staffId?: string | null;
  client: NewBookingClient;
  source: "walk_in" | "phone";
  notes?: string | null;
  /** What's added to the service: "id:2,other:1". */
  extras?: string;
  /** Clinic queue: the patient agreed to WhatsApp updates at the desk. */
  whatsappOptIn?: boolean;
}): Promise<Booking> {
  const { business, service, start } = args;
  if (!hasTeam(business)) throw new BookingError("invalid", "Front desk bookings require Team.");
  const extras = pickExtras(extrasOf(service, business), args.extras);
  if (!extras) throw new BookingError("invalid", "One of the extras isn’t offered any more. Please choose again.");
  const money = priced(business, service, service.priceMinor + extrasPrice(extras));
  const end = new Date(start.getTime() + (service.durationMinutes + extrasMinutes(extras)) * 60_000);
  const created = await db.transaction(async (tx) => {
    await lockBusiness(tx, business.id);
    const people = await staffForService(tx, business, service.id);
    if (args.staffId && !people.some((p) => p.id === args.staffId)) throw new BookingError("invalid", "Choose a staff member who offers this service.");
    const candidates: (string | null)[] = args.staffId
      ? [args.staffId]
      : people.length > 0
        ? people.map((p) => p.id)
        : [null];

    const sameDay = await loadAvailabilityInput(
      tx,
      business,
      service,
      dateKeyInZone(start, business.timezone),
      1,
      new Date(),
      undefined,
      { calendarBusy: false },
    );
    const capacity = service.kind === "group" ? service.capacity : 1;
    const isFree = (id: string | null) => {
      let seats = 0;
      for (const b of sameDay.bookings) {
        if (b.staffId !== id) continue;
        if (capacity > 1 && b.serviceId === service.id && b.start.getTime() === start.getTime()) {
          seats++;
          continue;
        }
        const bStart = b.start.getTime() - (b.bufferBeforeMinutes ?? 0) * 60_000;
        const bEnd = b.end.getTime() + (b.bufferAfterMinutes ?? 0) * 60_000;
        if (start.getTime() < bEnd && bStart < end.getTime()) return false;
      }
      return seats < capacity;
    };
    // Collective: everyone must be free; the first person leads. A class that's already on fills up first.
    const free = sameDay.collective
      ? sameDay.resources.every((r) => isFree(r.id))
        ? (sameDay.resources[0]?.id ?? null)
        : undefined
      : [...candidates.filter((id) => hasClass(sameDay, id, start)), ...candidates].find(isFree);
    if (free === undefined) {
      throw new BookingError(
        "slot_taken",
        args.staffId
          ? "Someone just took that time with this person. Please choose another time or person."
          : "Someone just took that time. Please choose another.",
      );
    }
    // A class that's already on has its room.
    const taken = hasClass(sameDay, free, start) ? undefined : sameDay.rooms?.find((room) => !roomFree(room, start.getTime(), end.getTime()));
    if (taken) throw new BookingError("slot_taken", `${taken.name} is in use then. Please choose another time.`);

    const client = await upsertClient(tx, business.id, args.client);
    const [booking] = await tx
      .insert(bookings)
      .values({
        businessId: business.id,
        serviceId: service.id,
        staffId: free,
        ...fixedMeet(service),
        packageSize: service.kind === "package" ? service.sessionsCount : null,
        clientId: client.id,
        code: await nextCode(tx, business.id),
        manageToken: randomToken(),
        startAt: start,
        endAt: end,
        status: "confirmed",
        source: args.source,
        notes: args.notes || null,
        whatsappOptIn: !!args.whatsappOptIn && !!args.client.phone,
        extras: extras.length ? extras : null,
        ...money,
        paymentStatus: money.totalMinor === 0 ? "none" : "pay_at_visit",
        amountDueMinor: money.totalMinor,
      })
      .returning();
    if (sameDay.collective) await saveCoHosts(tx, booking.id, sameDay.resources.map((r) => r.id), booking.staffId);
    return issueTicket(tx, booking, business, service);
  });
  await recordBookingEvent(created, "booking.created", { type: "user", id: business.ownerId }, { service_kind: service.kind });
  if (created.queueTicket) await recordQueueEvent(created, "queue.ticket_issued", null, { ticket: created.queueTicket, source: args.source });
  return created;
}

/** Loads a booking with everything the confirmation and owner views show. */
export const getBookingByToken = cache(async (token: string) => {
  const booking = await db.query.bookings.findFirst({ where: eq(bookings.manageToken, token) });
  if (!booking) return null;
  return withRelations(booking);
});

export async function getBookingById(id: string) {
  const booking = await db.query.bookings.findFirst({ where: eq(bookings.id, id) });
  if (!booking) return null;
  return withRelations(booking);
}

export type BookingWithRelations = NonNullable<Awaited<ReturnType<typeof getBookingById>>>;

export async function getOwnedBooking(businessId: string, bookingId: string) {
  const booking = await db.query.bookings.findFirst({
    where: and(eq(bookings.id, bookingId), eq(bookings.businessId, businessId)),
  });
  return booking ?? null;
}

async function withRelations(booking: Booking) {
  const [business, service, client, staffMember, coHosts] = await Promise.all([
    db.query.businesses.findFirst({ where: (b, { eq }) => eq(b.id, booking.businessId) }),
    db.query.services.findFirst({ where: eq(services.id, booking.serviceId) }),
    db.query.clients.findFirst({ where: eq(clients.id, booking.clientId) }),
    booking.staffId
      ? db.query.staff.findFirst({ where: (s, { eq }) => eq(s.id, booking.staffId!) })
      : Promise.resolve(null),
    db
      .select({ id: staff.id, name: staff.name })
      .from(bookingHosts)
      .innerJoin(staff, eq(staff.id, bookingHosts.staffId))
      .where(eq(bookingHosts.bookingId, booking.id))
      .orderBy(asc(staff.sortOrder), asc(staff.name)),
  ]);
  if (!business || business.suspendedAt || !service || !client) return null;
  /** Everyone hosting: the lead first, then co-hosts of a collective booking. */
  const hosts = [...(staffMember ? [{ id: staffMember.id, name: staffMember.name }] : []), ...coHosts];
  return { booking, business: effectiveBusiness(business), service, client, staff: staffMember ?? null, hosts };
}

export type ClientChangeResult = { ok: true; booking: Booking } | { ok: false; error: string; slotTaken?: boolean };

const cleanReason = (r?: string | null) => r?.trim().slice(0, 500) || null;

/** The client cancels from their booking page, within the business's policy. */
export async function cancelByClient(token: string, reason?: string | null, now = new Date()): Promise<ClientChangeResult> {
  const result = await db.transaction(async (tx): Promise<ClientChangeResult> => {
    const [booking] = await tx.select().from(bookings).where(eq(bookings.manageToken, token)).for("update");
    if (!booking) return { ok: false, error: "This booking wasn’t found." };
    const [business, service] = await Promise.all([
      tx.query.businesses.findFirst({ where: (b, { eq }) => eq(b.id, booking.businessId) }),
      tx.query.services.findFirst({ where: eq(services.id, booking.serviceId) }),
    ]);
    if (!business || business.suspendedAt || !service) return { ok: false, error: "This booking wasn’t found." };
    const rules = policyOf(business);
    const check = clientChange("cancel", rules, booking, now);
    if (!check.ok) return { ok: false, error: blockedMessage("cancel", check, rules, business.name) };
    const [row] = await tx
      .update(bookings)
      .set({ status: "cancelled", cancelledAt: now, cancelReason: cleanReason(reason) })
      .where(
        and(
          eq(bookings.id, booking.id),
          ne(bookings.status, "cancelled"),
          // A package or series session can be cancelled only before it happens and before it's marked.
          or(and(isNull(bookings.packageSize), isNull(bookings.packageRootId)), and(gt(bookings.startAt, now), eq(bookings.attendance, "unknown"))),
        ),
      )
      .returning();
    if (!row) return { ok: false, error: `This booking can’t be cancelled online. Please contact ${business.name}.` };
    return { ok: true, booking: givesBack(booking) ? await giveBack(tx, row, business, service) : row };
  });
  if (result.ok) {
    const row = result.booking;
    await recordBookingEvent(row, "booking.cancelled", { type: "client", id: row.clientId }, { by: "client", reason_given: !!row.cancelReason });
    await touchLineOf(row);
  }
  return result;
}

/** The owner cancels a booking or declines a request. Answers with the booking as it was, or null if it was off already. */
export async function cancelByOwner(business: Business, bookingId: string, now = new Date()): Promise<Booking | null> {
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(bookings).where(and(eq(bookings.id, bookingId), eq(bookings.businessId, business.id))).for("update");
    if (!before || before.status === "cancelled") return null;
    const [row] = await tx.update(bookings).set({ status: "cancelled", cancelledAt: now }).where(eq(bookings.id, before.id)).returning();
    const service = await tx.query.services.findFirst({ where: eq(services.id, before.serviceId), columns: { priceMinor: true } });
    if (service && givesBack(before)) await giveBack(tx, row, business, service);
    return before;
  });
}

/**
 * The client moves their booking to a new time (and maybe another person),
 * within the business's policy. The new slot is checked under the business
 * lock, ignoring the booking's own old time. Emails, calendar events and the
 * video link are redone by afterBookingRescheduled.
 */
export async function rescheduleByClient(
  token: string,
  args: { startIso: string; staffId?: string | null; reason?: string | null },
  now = new Date(),
): Promise<ClientChangeResult> {
  const result = await db.transaction(async (tx): Promise<ClientChangeResult> => {
    const found = await tx.query.bookings.findFirst({ where: eq(bookings.manageToken, token) });
    if (!found) return { ok: false, error: "This booking wasn’t found." };
    await lockBusiness(tx, found.businessId);
    // Read again under the lock: a cancel or another move may have just happened.
    const booking = (await tx.query.bookings.findFirst({ where: eq(bookings.id, found.id) }))!;
    const [business, service] = await Promise.all([
      tx.query.businesses.findFirst({ where: (b, { eq }) => eq(b.id, booking.businessId) }),
      tx.query.services.findFirst({ where: eq(services.id, booking.serviceId) }),
    ]);
    if (!business || business.suspendedAt || !service) return { ok: false, error: "This booking wasn’t found." };
    const rules = policyOf(business);
    const check = clientChange("reschedule", rules, booking, now);
    if (!check.ok) return { ok: false, error: blockedMessage("reschedule", check, rules, business.name) };

    const start = new Date(args.startIso);
    if (Number.isNaN(start.getTime())) return { ok: false, error: "Please choose a time." };
    if (start.getTime() === booking.startAt.getTime() && (!args.staffId || args.staffId === booking.staffId)) {
      return { ok: false, error: "That’s your current time. Please choose a different one." };
    }
    // Keep the length the client chose when they booked.
    const lengthMs = booking.endAt.getTime() - booking.startAt.getTime();
    const input = await loadAvailabilityInput(tx, business, service, dateKeyInZone(start, business.timezone), 1, now, undefined, {
      exclude: { id: booking.id },
      durationMinutes: Math.round(lengthMs / 60_000),
    });
    const pick = pickResourceForSlot(input, args.startIso, args.staffId ?? null);
    if (!pick.ok) return { ok: false, error: "Someone just took that time. Please choose another.", slotTaken: true };

    const [row] = await tx
      .update(bookings)
      .set({
        startAt: start,
        endAt: new Date(start.getTime() + lengthMs),
        staffId: pick.resourceId,
        rescheduleCount: booking.rescheduleCount + 1,
        rescheduledAt: now,
        previousStartAt: booking.startAt,
        rescheduleReason: cleanReason(args.reason),
        // New time: new confirmation, owner note, reminder and calendar events.
        confirmationEmailAt: null,
        ownerNotifiedAt: null,
        reminderEmailAt: null,
        reminderOpenedAt: null,
        clientConfirmedAt: null,
        integrationsSyncedAt: null,
      })
      .where(eq(bookings.id, booking.id))
      .returning();
    // Reminders were for the old time.
    await tx.delete(bookingEmailSends).where(eq(bookingEmailSends.bookingId, booking.id));
    if (input.collective) await saveCoHosts(tx, booking.id, input.resources.map((r) => r.id), row.staffId);
    return { ok: true, booking: row };
  });
  if (result.ok) {
    const row = result.booking;
    await recordBookingEvent(row, "booking.rescheduled", { type: "client", id: row.clientId }, {
      by: "client",
      from: row.previousStartAt?.toISOString() ?? null,
      to: row.startAt.toISOString(),
      count: row.rescheduleCount,
      reason_given: !!row.rescheduleReason,
    });
  }
  return result;
}

export function hasEnded(booking: Pick<Booking, "endAt">, now = new Date()) {
  return booking.endAt.getTime() < now.getTime();
}

/**
 * Meeting poll: the owner picked a time. Each person who said yes or "if needed"
 * gets their own confirmed booking at that time (emails, calendar, reminders and
 * a manage link as usual). The owner chose the time, so it isn't rechecked.
 */
export async function bookPollTime(args: {
  business: Business;
  service: Service;
  start: Date;
  people: { voteId: string; name: string; email: string }[];
}): Promise<{ voteId: string; booking: Booking }[]> {
  const { business, service, start } = args;
  if (!canOffer(business, service) || service.kind === "package") throw new BookingError("invalid", "This service can't be booked from a poll.");
  return db.transaction(async (tx) => {
    await lockBusiness(tx, business.id);
    const input = await loadAvailabilityInput(tx, business, service, dateKeyInZone(start, business.timezone), 1, new Date(), null, { calendarBusy: false });
    let pick = pickResourceForSlot(input, start.toISOString());
    // The owner knows about the room. It mustn't change who is free.
    if (!pick.ok) pick = pickResourceForSlot({ ...input, rooms: [] }, start.toISOString());
    // One meeting, so one host for everyone: whoever is free then, else the first person.
    const staffId = pick.ok ? pick.resourceId : (input.resources[0]?.id ?? null);
    const out: { voteId: string; booking: Booking }[] = [];
    for (const p of args.people) {
      const client = await upsertClient(tx, business.id, { name: p.name, email: p.email });
      const [booking] = await tx
        .insert(bookings)
        .values({
          businessId: business.id,
          serviceId: service.id,
          staffId,
          ...fixedMeet(service),
          clientId: client.id,
          code: await nextCode(tx, business.id),
          manageToken: randomToken(),
          startAt: start,
          endAt: new Date(start.getTime() + service.durationMinutes * 60_000),
          status: "confirmed",
          source: "poll",
          ...initialPayment(business, service, service.priceMinor, service.depositMinor),
        })
        .returning();
      if (input.collective) await saveCoHosts(tx, booking.id, input.resources.map((r) => r.id), staffId);
      out.push({ voteId: p.voteId, booking });
    }
    return out;
  });
}
