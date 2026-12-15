import "server-only";
import { recordEventSafe } from "./activity";
import { and, eq, isNull, max, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import type { Tx } from "@/db/create";
import {
  bookings,
  clients,
  services,
  singleUseLinks,
  type Booking,
  type Business,
  type Service,
} from "@/db/schema";
import { pickResourceForSlot } from "@/lib/availability";
import { blockedMessage, clientChange, policyOf } from "@/lib/booking-policy";
import { randomToken } from "@/lib/password";
import { dateKeyInZone } from "@/lib/time";
import { loadAvailabilityInput, staffForService } from "./availability";
import { issueTicket, recordQueueEvent, touchLineOf } from "./queue";

/** Records a booking-lifecycle event (best effort, never blocks the booking). */
export async function recordBookingEvent(
  booking: Pick<Booking, "id" | "businessId" | "status" | "source" | "paymentStatus">,
  key: string,
  actor: { type: "user" | "client" | "system" | "worker"; id?: string | null },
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

/** How much the client owes and in what state, before any payment. */
export function initialPayment(service: Service, business: Business) {
  if (service.priceMinor === 0) return { paymentStatus: "none" as const, amountDueMinor: 0 };
  if (service.depositMinor > 0) {
    return { paymentStatus: "due" as const, amountDueMinor: service.depositMinor };
  }
  return {
    paymentStatus: business.allowPayAtVisit ? ("pay_at_visit" as const) : ("due" as const),
    amountDueMinor: service.priceMinor,
  };
}

async function lockBusiness(tx: Tx, businessId: string) {
  // Serializes bookings per business so two clients can't take the same slot.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${businessId}))`);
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

/** A client books online. Re-checks the slot inside the lock. */
export async function createOnlineBooking(args: {
  business: Business;
  service: Service;
  startIso: string;
  staffId?: string | null;
  client: NewBookingClient;
  answers?: Record<string, string>;
  inviteeTimezone?: string | null;
  /** Books through a single-use link; it is spent with this booking. */
  singleUseLinkId?: string | null;
  /** Clinic queue: the patient ticked "send me WhatsApp updates". */
  whatsappOptIn?: boolean;
}): Promise<Booking> {
  const { business, service } = args;
  const created = await db.transaction(async (tx) => {
    await lockBusiness(tx, business.id);
    if (args.singleUseLinkId) {
      const link = await tx.query.singleUseLinks.findFirst({
        where: and(eq(singleUseLinks.id, args.singleUseLinkId), isNull(singleUseLinks.usedAt)),
      });
      if (!link) throw new BookingError("invalid", "This link has already been used.");
    }
    const now = new Date();
    const start = new Date(args.startIso);
    const input = await loadAvailabilityInput(
      tx,
      business,
      service,
      dateKeyInZone(start, business.timezone),
      1,
      now,
    );
    const pick = pickResourceForSlot(input, args.startIso, args.staffId ?? null);
    if (!pick.ok) throw new BookingError("slot_taken", "Someone just took that time. Please choose another.");

    const client = await upsertClient(tx, business.id, args.client);
    const [booking] = await tx
      .insert(bookings)
      .values({
        businessId: business.id,
        serviceId: service.id,
        staffId: pick.resourceId,
        clientId: client.id,
        code: await nextCode(tx, business.id),
        manageToken: randomToken(),
        startAt: start,
        endAt: new Date(start.getTime() + service.durationMinutes * 60_000),
        status: service.requiresApproval ? "pending_approval" : "confirmed",
        source: "online",
        answers: args.answers ?? null,
        inviteeTimezone: args.inviteeTimezone ?? null,
        whatsappOptIn: !!args.whatsappOptIn && !!args.client.phone,
        ...initialPayment(service, business),
      })
      .returning();
    if (args.singleUseLinkId) {
      await tx
        .update(singleUseLinks)
        .set({ usedAt: new Date(), bookingId: booking.id })
        .where(eq(singleUseLinks.id, args.singleUseLinkId));
    }
    return issueTicket(tx, booking, business, service);
  });
  await recordBookingEvent(created, "booking.created", { type: "client", id: created.clientId }, {
    service_kind: service.kind,
    one_time_link: !!args.singleUseLinkId,
    needs_approval: service.requiresApproval,
  });
  if (created.queueTicket) await recordQueueEvent(created, "queue.ticket_issued", null, { ticket: created.queueTicket, source: "online" });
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
  /** Clinic queue: the patient agreed to WhatsApp updates at the desk. */
  whatsappOptIn?: boolean;
}): Promise<Booking> {
  const { business, service, start } = args;
  const end = new Date(start.getTime() + service.durationMinutes * 60_000);
  const created = await db.transaction(async (tx) => {
    await lockBusiness(tx, business.id);
    const people = await staffForService(tx, business.id, service.id);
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
    const free = candidates.find((id) => {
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
    });
    if (free === undefined) {
      throw new BookingError(
        "slot_taken",
        args.staffId
          ? "Someone just took that time with this person. Please choose another time or person."
          : "Someone just took that time. Please choose another.",
      );
    }

    const client = await upsertClient(tx, business.id, args.client);
    const [booking] = await tx
      .insert(bookings)
      .values({
        businessId: business.id,
        serviceId: service.id,
        staffId: free,
        clientId: client.id,
        code: await nextCode(tx, business.id),
        manageToken: randomToken(),
        startAt: start,
        endAt: end,
        status: "confirmed",
        source: args.source,
        notes: args.notes || null,
        whatsappOptIn: !!args.whatsappOptIn && !!args.client.phone,
        ...(service.priceMinor === 0
          ? { paymentStatus: "none" as const, amountDueMinor: 0 }
          : { paymentStatus: "pay_at_visit" as const, amountDueMinor: service.priceMinor }),
      })
      .returning();
    return issueTicket(tx, booking, business, service);
  });
  await recordBookingEvent(created, "booking.created", { type: "user", id: business.ownerId }, { service_kind: service.kind });
  if (created.queueTicket) await recordQueueEvent(created, "queue.ticket_issued", null, { ticket: created.queueTicket, source: args.source });
  return created;
}

/** Loads a booking with everything the confirmation and owner views show. */
export async function getBookingByToken(token: string) {
  const booking = await db.query.bookings.findFirst({ where: eq(bookings.manageToken, token) });
  if (!booking) return null;
  return withRelations(booking);
}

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
  const [business, service, client, staffMember] = await Promise.all([
    db.query.businesses.findFirst({ where: (b, { eq }) => eq(b.id, booking.businessId) }),
    db.query.services.findFirst({ where: eq(services.id, booking.serviceId) }),
    db.query.clients.findFirst({ where: eq(clients.id, booking.clientId) }),
    booking.staffId
      ? db.query.staff.findFirst({ where: (s, { eq }) => eq(s.id, booking.staffId!) })
      : Promise.resolve(null),
  ]);
  if (!business || !service || !client) return null;
  return { booking, business, service, client, staff: staffMember ?? null };
}

export type ClientChangeResult = { ok: true; booking: Booking } | { ok: false; error: string; slotTaken?: boolean };

const cleanReason = (r?: string | null) => r?.trim().slice(0, 500) || null;

/** The client cancels from their booking page, within the business's policy. */
export async function cancelByClient(token: string, reason?: string | null, now = new Date()): Promise<ClientChangeResult> {
  const result = await db.transaction(async (tx): Promise<ClientChangeResult> => {
    const booking = await tx.query.bookings.findFirst({ where: eq(bookings.manageToken, token) });
    if (!booking) return { ok: false, error: "This booking wasn’t found." };
    const business = await tx.query.businesses.findFirst({ where: (b, { eq }) => eq(b.id, booking.businessId) });
    if (!business) return { ok: false, error: "This booking wasn’t found." };
    const rules = policyOf(business);
    const check = clientChange("cancel", rules, booking, now);
    if (!check.ok) return { ok: false, error: blockedMessage("cancel", check, rules, business.name) };
    const [row] = await tx
      .update(bookings)
      .set({ status: "cancelled", cancelledAt: now, cancelReason: cleanReason(reason) })
      .where(and(eq(bookings.id, booking.id), ne(bookings.status, "cancelled")))
      .returning();
    return row ? { ok: true, booking: row } : { ok: false, error: "This booking is cancelled." };
  });
  if (result.ok) {
    const row = result.booking;
    await recordBookingEvent(row, "booking.cancelled", { type: "client", id: row.clientId }, { by: "client", reason_given: !!row.cancelReason });
    await touchLineOf(row);
  }
  return result;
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
    if (!business || !service) return { ok: false, error: "This booking wasn’t found." };
    const rules = policyOf(business);
    const check = clientChange("reschedule", rules, booking, now);
    if (!check.ok) return { ok: false, error: blockedMessage("reschedule", check, rules, business.name) };

    const start = new Date(args.startIso);
    if (Number.isNaN(start.getTime())) return { ok: false, error: "Please choose a time." };
    if (start.getTime() === booking.startAt.getTime() && (!args.staffId || args.staffId === booking.staffId)) {
      return { ok: false, error: "That’s your current time. Please choose a different one." };
    }
    const input = await loadAvailabilityInput(tx, business, service, dateKeyInZone(start, business.timezone), 1, now, undefined, {
      exclude: { id: booking.id, start: booking.startAt, end: booking.endAt },
    });
    const pick = pickResourceForSlot(input, args.startIso, args.staffId ?? null);
    if (!pick.ok) return { ok: false, error: "Someone just took that time. Please choose another.", slotTaken: true };

    const [row] = await tx
      .update(bookings)
      .set({
        startAt: start,
        endAt: new Date(start.getTime() + service.durationMinutes * 60_000),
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
