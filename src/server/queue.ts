import "server-only";
import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import type { Tx } from "@/db/create";
import { bookings, businesses, clinicQueues, services, staff, type Booking, type Business, type Service } from "@/db/schema";
import { buildView, positionOf, type LineEntry, type QueueView } from "@/lib/queue";
import { dateKeyInZone } from "@/lib/time";
import { recordEventSafe } from "./activity";

/**
 * Clinic queue: one line per doctor (staff member) per clinic day.
 * Tickets are numbered from 1 each day per doctor and handed out when a
 * booking is confirmed, online or at the desk; requests awaiting approval get
 * theirs on approval. Only confirmed one-to-one bookings join a line.
 */

type DbLike = typeof db | Tx;

export const resourceKeyOf = (staffId: string | null) => staffId ?? "business";

/** The clinic day of a booking, in the business's time zone. */
export const clinicDay = (startAt: Date, business: Pick<Business, "timezone">) => dateKeyInZone(startAt, business.timezone);

async function lockQueue(tx: Tx, businessId: string, key: string, date: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`queue:${businessId}:${key}:${date}`}))`);
}

/** Bumps the line's version so open patient pages and desks pick up the change. */
async function touchQueue(tx: DbLike, businessId: string, key: string, date: string, set: { delayMinutes?: number } = {}) {
  await tx
    .insert(clinicQueues)
    .values({ businessId, resourceKey: key, date, ...set, version: 1 })
    .onConflictDoUpdate({
      target: [clinicQueues.businessId, clinicQueues.resourceKey, clinicQueues.date],
      set: { ...set, version: sql`${clinicQueues.version} + 1`, updatedAt: new Date() },
    });
}

/**
 * Gives a confirmed booking its ticket, inside the caller's transaction.
 * No-op when the clinic queue is off, the service isn't one-to-one, the
 * booking isn't confirmed, or it already has a ticket.
 */
export async function issueTicket(
  tx: Tx,
  booking: Booking,
  business: Pick<Business, "id" | "timezone" | "clinicQueueEnabled">,
  service: Pick<Service, "kind">,
): Promise<Booking> {
  if (!business.clinicQueueEnabled || service.kind !== "one_on_one" || booking.status !== "confirmed" || booking.queueTicket) {
    return booking;
  }
  const key = resourceKeyOf(booking.staffId);
  const date = clinicDay(booking.startAt, business);
  await lockQueue(tx, business.id, key, date);
  const [row] = await tx
    .insert(clinicQueues)
    .values({ businessId: business.id, resourceKey: key, date, nextTicket: 2, version: 1 })
    .onConflictDoUpdate({
      target: [clinicQueues.businessId, clinicQueues.resourceKey, clinicQueues.date],
      set: {
        nextTicket: sql`${clinicQueues.nextTicket} + 1`,
        version: sql`${clinicQueues.version} + 1`,
        updatedAt: new Date(),
      },
    })
    .returning({ next: clinicQueues.nextTicket });
  const [updated] = await tx
    .update(bookings)
    .set({ queueTicket: row.next - 1, queueDate: date, queueStatus: "waiting" })
    .where(eq(bookings.id, booking.id))
    .returning();
  return updated;
}

/** Records a ticket event; ticket numbers and minutes only, never patient details. */
export async function recordQueueEvent(
  b: Pick<Booking, "id" | "businessId">,
  key: string,
  actorId: string | null,
  extra: Record<string, string | number | boolean | null> = {},
) {
  await recordEventSafe({
    key,
    category: "booking",
    businessId: b.businessId,
    actor: { type: actorId ? "user" : "system", id: actorId },
    target: { type: "booking", id: b.id },
    channel: "web",
    result: "ok",
    traceId: `bk_${b.id.slice(0, 8)}`,
    metadata: extra,
  });
}

export interface LineRow extends LineEntry {
  bookingId: string;
  clientId: string;
  serviceId: string;
  source: Booking["source"];
}

/** Every ticket in one line (confirmed bookings only). */
export async function loadLine(businessId: string, key: string, date: string, tx: DbLike = db): Promise<LineRow[]> {
  const rows = await tx
    .select({
      id: bookings.id,
      ticket: bookings.queueTicket,
      startAt: bookings.startAt,
      endAt: bookings.endAt,
      status: bookings.queueStatus,
      calledAt: bookings.queueCalledAt,
      clientId: bookings.clientId,
      serviceId: bookings.serviceId,
      source: bookings.source,
    })
    .from(bookings)
    .where(
      and(
        eq(bookings.businessId, businessId),
        eq(bookings.queueDate, date),
        eq(bookings.status, "confirmed"),
        isNotNull(bookings.queueTicket),
        sql`coalesce(${bookings.staffId}::text, 'business') = ${key}`,
      ),
    )
    .orderBy(asc(bookings.queueTicket));
  return rows.map((r) => ({
    ...r,
    bookingId: r.id,
    ticket: r.ticket!,
    status: r.status ?? "waiting",
  }));
}

export async function loadQueueRow(businessId: string, key: string, date: string, tx: DbLike = db) {
  return (
    (await tx.query.clinicQueues.findFirst({
      where: and(eq(clinicQueues.businessId, businessId), eq(clinicQueues.resourceKey, key), eq(clinicQueues.date, date)),
    })) ?? null
  );
}

/* ---------- Patient view ---------- */

export interface PatientQueueState {
  /** "pending": awaiting approval; "upcoming": a later clinic day; "live": today's line. */
  phase: "none" | "pending" | "cancelled" | "upcoming" | "live";
  ticket: number | null;
  date: string | null;
  status: "waiting" | "called" | "completed" | "no_show" | null;
  nowServing: number | null;
  ahead: number;
  /** ISO time the patient should expect to be called. */
  estimatedStart: string | null;
  /** Set when the wait can't count down by itself (see Position.hold): show it steady. */
  estimateHold: "idle" | "overrun" | null;
  delayMinutes: number;
  version: number;
  serverNow: string;
}

/** What a patient's live queue shows. Ticket numbers only, no other patients' details. */
export async function patientQueueState(booking: Booking, business: Business, now = new Date()): Promise<PatientQueueState> {
  const base: PatientQueueState = {
    phase: "none",
    ticket: booking.queueTicket,
    date: booking.queueDate,
    status: null,
    nowServing: null,
    ahead: 0,
    estimatedStart: null,
    estimateHold: null,
    delayMinutes: 0,
    version: 0,
    serverNow: now.toISOString(),
  };
  if (booking.status === "cancelled") return { ...base, phase: "cancelled" };
  if (booking.status === "pending_approval") return { ...base, phase: business.clinicQueueEnabled ? "pending" : "none" };
  if (!booking.queueTicket || !booking.queueDate) return base;

  const key = resourceKeyOf(booking.staffId);
  const [line, row] = await Promise.all([
    loadLine(business.id, key, booking.queueDate),
    loadQueueRow(business.id, key, booking.queueDate),
  ]);
  const view = buildView(line);
  const delay = row?.delayMinutes ?? 0;
  const pos = positionOf(view, booking.id, now, delay);
  const today = dateKeyInZone(now, business.timezone);
  return {
    ...base,
    phase: booking.queueDate > today ? "upcoming" : "live",
    status: pos.status === "not_in_line" ? null : pos.status,
    nowServing: view.serving?.ticket ?? null,
    ahead: pos.ahead,
    estimatedStart: pos.estimatedStart?.toISOString() ?? null,
    estimateHold: pos.hold,
    delayMinutes: delay,
    version: row?.version ?? 0,
  };
}

/* ---------- Desk ---------- */

export interface DeskLine {
  key: string;
  doctor: string;
  view: QueueView;
  rows: Map<string, LineRow & { clientName: string; serviceName: string }>;
  delayMinutes: number;
  version: number;
}

/** Today's lines for the desk, one per doctor with tickets. */
export async function deskLines(business: Business, date: string): Promise<DeskLine[]> {
  const rows = await db
    .select({
      id: bookings.id,
      ticket: bookings.queueTicket,
      startAt: bookings.startAt,
      endAt: bookings.endAt,
      status: bookings.queueStatus,
      calledAt: bookings.queueCalledAt,
      clientId: bookings.clientId,
      serviceId: bookings.serviceId,
      source: bookings.source,
      staffId: bookings.staffId,
      clientName: sql<string>`(select c.name from clients c where c.id = ${bookings.clientId})`,
      serviceName: services.name,
    })
    .from(bookings)
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .where(
      and(
        eq(bookings.businessId, business.id),
        eq(bookings.queueDate, date),
        eq(bookings.status, "confirmed"),
        isNotNull(bookings.queueTicket),
      ),
    );
  const [people, queueRows] = await Promise.all([
    db.select({ id: staff.id, name: staff.name }).from(staff).where(eq(staff.businessId, business.id)),
    db.select().from(clinicQueues).where(and(eq(clinicQueues.businessId, business.id), eq(clinicQueues.date, date))),
  ]);
  const byKey = new Map<string, DeskLine>();
  for (const r of rows) {
    const key = resourceKeyOf(r.staffId);
    let line = byKey.get(key);
    if (!line) {
      const q = queueRows.find((x) => x.resourceKey === key);
      line = {
        key,
        doctor: people.find((p) => p.id === r.staffId)?.name ?? business.name,
        view: buildView([]),
        rows: new Map(),
        delayMinutes: q?.delayMinutes ?? 0,
        version: q?.version ?? 0,
      };
      byKey.set(key, line);
    }
    line.rows.set(r.id, { ...r, bookingId: r.id, ticket: r.ticket!, status: r.status ?? "waiting" });
  }
  for (const line of byKey.values()) line.view = buildView([...line.rows.values()]);
  return [...byKey.values()].sort((a, b) => a.doctor.localeCompare(b.doctor));
}

export type DeskAction =
  | { type: "call_next"; key: string }
  | { type: "call"; bookingId: string }
  | { type: "finish"; bookingId: string }
  | { type: "no_show"; bookingId: string }
  | { type: "return"; bookingId: string }
  | { type: "delay"; key: string; minutes: number }
  | { type: "clear_delay"; key: string };

export class QueueError extends Error {}

/**
 * Applies a desk action to today's line, under a per-line lock. Returns the
 * line it changed and, for a finished visit, the booking (to start its
 * follow-up timer).
 */
export async function applyDeskAction(
  business: Business,
  action: DeskAction,
  now = new Date(),
): Promise<{ key: string; date: string; completed?: Booking; affected?: Booking }> {
  const date = dateKeyInZone(now, business.timezone);
  return db.transaction(async (tx) => {
    let booking: Booking | undefined;
    let key: string;
    if ("bookingId" in action) {
      booking = await tx.query.bookings.findFirst({
        where: and(eq(bookings.id, action.bookingId), eq(bookings.businessId, business.id)),
      });
      if (!booking || !booking.queueTicket || !booking.queueDate) throw new QueueError("That ticket isn't in a queue.");
      if (booking.status !== "confirmed") throw new QueueError("That booking is no longer confirmed.");
      key = resourceKeyOf(booking.staffId);
      await lockQueue(tx, business.id, key, booking.queueDate);
      booking = await tx.query.bookings.findFirst({ where: eq(bookings.id, booking.id) });
    } else {
      key = action.key;
      await lockQueue(tx, business.id, key, date);
    }
    const lineDate = booking?.queueDate ?? date;
    const line = buildView(await loadLine(business.id, key, lineDate, tx));
    const actor = business.ownerId;

    switch (action.type) {
      case "call_next":
      case "call": {
        if (line.serving) throw new QueueError(`Finish #${line.serving.ticket} or mark a no-show first.`);
        const target = action.type === "call" ? line.waiting.find((e) => e.id === action.bookingId) : line.waiting[0];
        if (!target) throw new QueueError(action.type === "call" ? "That ticket isn't waiting." : "Nobody is waiting.");
        const [b] = await tx
          .update(bookings)
          .set({ queueStatus: "serving", queueCalledAt: now, attendance: "arrived" })
          .where(eq(bookings.id, target.id))
          .returning();
        await touchQueue(tx, business.id, key, lineDate);
        await recordQueueEvent(b, "queue.called", actor, { ticket: target.ticket, out_of_order: target.id !== line.waiting[0]?.id });
        return { key, date: lineDate, affected: b };
      }
      case "finish": {
        if (booking!.queueStatus !== "serving") throw new QueueError("Only the patient being seen can be finished.");
        const [b] = await tx
          .update(bookings)
          .set({ queueStatus: "completed", queueCompletedAt: now })
          .where(eq(bookings.id, booking!.id))
          .returning();
        await touchQueue(tx, business.id, key, lineDate);
        await recordQueueEvent(b, "queue.completed", actor, { ticket: b.queueTicket });
        return { key, date: lineDate, completed: b };
      }
      case "no_show": {
        if (booking!.queueStatus !== "serving" && booking!.queueStatus !== "waiting") {
          throw new QueueError("That ticket is already closed.");
        }
        const [b] = await tx
          .update(bookings)
          .set({ queueStatus: "no_show", attendance: "no_show" })
          .where(eq(bookings.id, booking!.id))
          .returning();
        await touchQueue(tx, business.id, key, lineDate);
        await recordQueueEvent(b, "queue.no_show", actor, { ticket: b.queueTicket });
        return { key, date: lineDate, affected: b };
      }
      case "return": {
        // Undo a no-show: the patient turned up after all.
        if (booking!.queueStatus !== "no_show") throw new QueueError("Only a no-show can go back in line.");
        const [b] = await tx
          .update(bookings)
          .set({ queueStatus: "waiting", attendance: "late" })
          .where(eq(bookings.id, booking!.id))
          .returning();
        await touchQueue(tx, business.id, key, lineDate);
        await recordQueueEvent(b, "queue.returned", actor, { ticket: b.queueTicket });
        return { key, date: lineDate, affected: b };
      }
      case "delay":
      case "clear_delay": {
        const current = await loadQueueRow(business.id, key, lineDate, tx);
        const minutes = action.type === "delay" ? Math.min(240, Math.max(0, (current?.delayMinutes ?? 0) + action.minutes)) : 0;
        await touchQueue(tx, business.id, key, lineDate, { delayMinutes: minutes });
        await recordEventSafe({
          key: action.type === "delay" ? "queue.delay_added" : "queue.delay_cleared",
          category: "booking",
          businessId: business.id,
          actor: { type: "user", id: actor },
          channel: "web",
          result: "ok",
          metadata: { minutes: action.type === "delay" ? action.minutes : 0, total_delay: minutes },
        });
        return { key, date: lineDate };
      }
    }
  });
}

/** After a cancellation or approval elsewhere: refresh open pages for that line. */
export async function touchLineOf(booking: Pick<Booking, "businessId" | "staffId" | "queueDate">) {
  if (!booking.queueDate) return;
  await touchQueue(db, booking.businessId, resourceKeyOf(booking.staffId), booking.queueDate);
}

export async function clinicBusiness(businessId: string) {
  return (await db.query.businesses.findFirst({ where: (b, { and, eq, isNull }) => and(eq(b.id, businessId), isNull(b.suspendedAt)) })) ?? null;
}
