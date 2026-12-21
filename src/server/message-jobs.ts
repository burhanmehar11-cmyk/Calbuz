import { hasPro, hasTeam } from "@/lib/access";
import "server-only";
import { and, eq, inArray, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  activityEvents,
  bookings,
  businesses,
  clients,
  messageJobs,
  services,
  staff,
  whatsappOptOuts,
  type Booking,
  type MessageJob,
  type MessageJobKind,
} from "@/db/schema";
import { buildView, followUpDueAt, positionOf, turnAlertDue, turnAlertReady, waitMinutes } from "@/lib/queue";
import { dateKeyInZone, formatDate, formatTime } from "@/lib/time";
import { recordEventSafe } from "./activity";
import { recordBookingEvent } from "./bookings";
import { loadLine, loadQueueRow, resourceKeyOf } from "./queue";
import { senderStatus, sendTemplate, templateName, type TemplateMessage } from "./whatsapp";
import { businessSender, type OwnSender } from "./whatsapp-connect";

/**
 * WhatsApp automation for the clinic queue, on a persistent job table.
 *
 *  queue_ticket  when the booking is confirmed: ticket number + live queue link
 *  turn_alert    once, when the live estimate first reaches ~15 minutes
 *  follow_up     N days after the visit is marked completed (per service, default 7)
 *
 * Each (kind, booking) is queued at most once (unique dedupe key). Dispatch
 * claims a job (pending → sending) before sending, rechecks consent, booking
 * status and timing, and never re-sends a job whose outcome is unknown, so a
 * retried run can't send twice.
 */

const dedupeKey = (kind: MessageJobKind, bookingId: string) => `${kind}:${bookingId}`;
const MAX_ATTEMPTS = 5;
const CLAIM_MS = 5 * 60_000;

async function enqueue(b: Pick<Booking, "id" | "businessId">, kind: MessageJobKind, dueAt: Date) {
  await db
    .insert(messageJobs)
    .values({ businessId: b.businessId, bookingId: b.id, kind, dedupeKey: dedupeKey(kind, b.id), dueAt })
    .onConflictDoNothing({ target: messageJobs.dedupeKey });
}

/** Called once a booking is confirmed with a ticket (online, walk-in or approved). */
export async function scheduleForConfirmed(bookingId: string, now = new Date()) {
  const row = await db
    .select({ booking: bookings, phone: clients.phone, plan: businesses.plan, enabled: businesses.clinicQueueEnabled })
    .from(bookings)
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .where(eq(bookings.id, bookingId))
    .then((r) => r[0]);
  if (!row || !hasTeam(row) || !row.enabled || !row.booking.queueTicket || !row.booking.whatsappOptIn || !row.phone) return;
  await enqueue(row.booking, "queue_ticket", now);
  await enqueue(row.booking, "turn_alert", turnAlertDue(row.booking.startAt, now));
  await refreshTurnAlerts(row.booking.businessId, resourceKeyOf(row.booking.staffId), row.booking.queueDate!, now);
}

/**
 * Moves pending turn alerts for one line to when each estimate will reach
 * 15 minutes: earlier after a queue jump, later when the doctor runs late.
 */
export async function refreshTurnAlerts(businessId: string, key: string, date: string, now = new Date()) {
  const [line, row] = await Promise.all([loadLine(businessId, key, date), loadQueueRow(businessId, key, date)]);
  const view = buildView(line);
  if (view.waiting.length === 0) return;
  const pending = await db
    .select({ id: messageJobs.id, bookingId: messageJobs.bookingId })
    .from(messageJobs)
    .where(
      and(
        eq(messageJobs.kind, "turn_alert"),
        eq(messageJobs.status, "pending"),
        inArray(
          messageJobs.bookingId,
          view.waiting.map((w) => w.id),
        ),
      ),
    );
  for (const job of pending) {
    const pos = positionOf(view, job.bookingId, now, row?.delayMinutes ?? 0);
    if (!pos.estimatedStart) continue;
    await db
      .update(messageJobs)
      .set({ dueAt: turnAlertDue(pos.estimatedStart, now), updatedAt: now })
      .where(and(eq(messageJobs.id, job.id), eq(messageJobs.status, "pending")));
  }
}

/** Starts the follow-up timer for a visit the doctor just marked completed. */
export async function scheduleFollowUp(booking: Booking) {
  if (!booking.queueCompletedAt || !booking.whatsappOptIn) return;
  const row = await db
    .select({ days: services.followUpDays, tz: businesses.timezone, phone: clients.phone })
    .from(bookings)
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .where(eq(bookings.id, booking.id))
    .then((r) => r[0]);
  if (!row || row.days == null || row.days < 1 || !row.phone) return;
  await enqueue(booking, "follow_up", followUpDueAt(booking.queueCompletedAt, row.days, row.tz));
}

/** True when this number has opted out of this business's (or all) WhatsApp messages. */
export async function isOptedOut(phone: string, businessId: string) {
  const row = await db.query.whatsappOptOuts.findFirst({
    where: and(eq(whatsappOptOuts.phone, phone), or(isNull(whatsappOptOuts.businessId), eq(whatsappOptOuts.businessId, businessId))),
  });
  return !!row;
}

/* ---------- Dispatch ---------- */

type Outcome = { send: TemplateMessage } | { skip: string } | { later: Date };

async function decide(job: MessageJob, now: Date): Promise<Outcome> {
  const booking = await db.query.bookings.findFirst({ where: eq(bookings.id, job.bookingId) });
  if (!booking) return { skip: "booking_missing" };
  const [business, service, client, doctor] = await Promise.all([
    db.query.businesses.findFirst({ where: eq(businesses.id, booking.businessId) }),
    db.query.services.findFirst({ where: eq(services.id, booking.serviceId) }),
    db.query.clients.findFirst({ where: eq(clients.id, booking.clientId) }),
    booking.staffId ? db.query.staff.findFirst({ where: eq(staff.id, booking.staffId) }) : Promise.resolve(undefined),
  ]);
  if (!business || business.suspendedAt || !service || !client) return { skip: "booking_missing" };
  if (booking.status === "cancelled") return { skip: "cancelled" };
  if (booking.status !== "confirmed") return { skip: "not_confirmed" };
  if (job.kind === "appointment_reminder") {
    if (!hasPro(business) || !business.automaticReminders) return { skip: "reminders_off" };
    if (!booking.reminderConsent || !client.phone || await isOptedOut(client.phone, business.id)) return { skip: "no_consent" };
    if (booking.startAt <= now) return { skip: "stale" };
    const zone = business.timezone;
    return { send: {
      kind: job.kind, to: client.phone,
      body: [business.name, formatDate(booking.startAt, zone), formatTime(booking.startAt, zone) + " " + zone],
      buttonUrlSuffix: `b/${booking.manageToken}`,
    } };
  }
  if (!hasTeam(business) || !business.clinicQueueEnabled) return { skip: "queue_off" };
  if (!booking.whatsappOptIn) return { skip: "no_consent" };
  if (!client.phone) return { skip: "no_phone" };
  if (await isOptedOut(client.phone, business.id)) return { skip: "opted_out" };

  const tz = business.timezone;
  const today = dateKeyInZone(now, tz);
  const queueLink = `b/${booking.manageToken}`;

  switch (job.kind) {
    case "queue_ticket": {
      if (!booking.queueTicket || !booking.queueDate) return { skip: "no_ticket" };
      if (booking.queueDate < today || booking.queueStatus === "completed" || booking.queueStatus === "no_show") {
        return { skip: "stale" };
      }
      const when = `${formatDate(booking.startAt, tz)}, ${formatTime(booking.startAt, tz)}${doctor ? ` with ${doctor.name}` : ""}`;
      return {
        send: {
          kind: "queue_ticket",
          to: client.phone,
          body: [business.name, when, String(booking.queueTicket)],
          buttonUrlSuffix: queueLink,
        },
      };
    }
    case "turn_alert": {
      if (booking.queueStatus === "no_show") return { skip: "no_show" };
      if (booking.queueStatus !== "waiting" || !booking.queueDate) return { skip: "already_called" };
      if (booking.queueDate < today) return { skip: "stale" };
      // Recheck the live estimate right before sending.
      const key = resourceKeyOf(booking.staffId);
      const [line, row] = await Promise.all([loadLine(business.id, key, booking.queueDate), loadQueueRow(business.id, key, booking.queueDate)]);
      const pos = positionOf(buildView(line), booking.id, now, row?.delayMinutes ?? 0);
      if (!pos.estimatedStart) return { skip: "not_in_line" };
      if (booking.queueDate > today || !turnAlertReady(pos.estimatedStart, now)) return { later: turnAlertDue(pos.estimatedStart, now) };
      return {
        send: {
          kind: "turn_alert",
          to: client.phone,
          body: [business.name, String(Math.max(1, waitMinutes(pos.estimatedStart, now)))],
          buttonUrlSuffix: queueLink,
        },
      };
    }
    case "follow_up": {
      if (booking.queueStatus === "no_show" || booking.attendance === "no_show") return { skip: "no_show" };
      if (booking.queueStatus !== "completed" || !booking.queueCompletedAt) return { skip: "not_completed" };
      if (!service.active || service.followUpDays == null) return { skip: "follow_up_off" };
      // Already booked again since this visit? Then don't ask.
      const again = await db
        .select({ id: bookings.id })
        .from(bookings)
        .where(
          and(
            eq(bookings.businessId, business.id),
            eq(bookings.clientId, booking.clientId),
            ne(bookings.id, booking.id),
            ne(bookings.status, "cancelled"),
            or(sql`${bookings.createdAt} > ${booking.queueCompletedAt.toISOString()}::timestamptz`, sql`${bookings.startAt} > ${booking.queueCompletedAt.toISOString()}::timestamptz`),
          ),
        )
        .limit(1);
      if (again.length) return { skip: "rebooked" };
      return {
        send: {
          kind: "follow_up",
          to: client.phone,
          body: [business.name],
          buttonUrlSuffix: `${business.slug}/${service.slug}?ref=follow_up`,
        },
      };
    }
  }
}

export interface DispatchResult {
  sent: number;
  skipped: number;
  failed: number;
  postponed: number;
  setupRequired: boolean;
}

/**
 * Sends due messages. Safe to run from several places at once (cron, after a
 * desk action, after a booking): each job is claimed before it is sent.
 */
export async function dispatchDueJobs(opts: { now?: Date; businessId?: string; limit?: number } = {}): Promise<DispatchResult> {
  const now = opts.now ?? new Date();
  const result: DispatchResult = { sent: 0, skipped: 0, failed: 0, postponed: 0, setupRequired: false };

  // A claim that ran out means a run died mid-send: we can't know if WhatsApp
  // got it, so don't risk sending twice.
  await db
    .update(messageJobs)
    .set({ status: "failed", reason: "outcome_unknown", updatedAt: now })
    .where(and(eq(messageJobs.status, "sending"), lt(messageJobs.lockedUntil, now)));

  const due = await db
    .select()
    .from(messageJobs)
    .where(
      and(
        eq(messageJobs.status, "pending"),
        lte(messageJobs.dueAt, now),
        opts.businessId ? eq(messageJobs.businessId, opts.businessId) : undefined,
      ),
    )
    .orderBy(messageJobs.dueAt)
    .limit(opts.limit ?? 100);

  const owners = new Map<string, OwnSender | null>();
  for (const candidate of due) {
    const [job] = await db
      .update(messageJobs)
      .set({ status: "sending", lockedUntil: new Date(now.getTime() + CLAIM_MS), attempts: sql`${messageJobs.attempts} + 1`, updatedAt: now })
      .where(and(eq(messageJobs.id, candidate.id), eq(messageJobs.status, "pending")))
      .returning();
    if (!job) continue; // another run has it

    const release = (set: Partial<typeof messageJobs.$inferInsert>) =>
      db.update(messageJobs).set({ lockedUntil: null, updatedAt: now, ...set }).where(eq(messageJobs.id, job.id));

    let outcome: Outcome;
    try {
      outcome = await decide(job, now);
    } catch (err) {
      console.error("[whatsapp] job check failed", job.id, err);
      await release({ status: "pending", attempts: job.attempts - 1, dueAt: new Date(now.getTime() + 60_000) });
      continue;
    }
    const booking = await db.query.bookings.findFirst({ where: eq(bookings.id, job.bookingId) });
    const event = (result: "ok" | "failed" | "skipped", reason?: string, extra: Record<string, string> = {}) =>
      booking
        ? recordBookingEvent(booking, `messaging.whatsapp_${job.kind}`, { type: "worker", id: "whatsapp" }, { kind: job.kind, ...extra }, result, reason)
        : Promise.resolve();

    if ("later" in outcome) {
      await release({ status: "pending", attempts: job.attempts - 1, dueAt: outcome.later });
      result.postponed++;
      continue;
    }
    if ("skip" in outcome) {
      await release({ status: "skipped", reason: outcome.skip });
      await event("skipped", outcome.skip);
      result.skipped++;
      continue;
    }
    // The business's own connected number sends when there is one; else the platform's.
    if (!owners.has(job.businessId)) owners.set(job.businessId, await businessSender(job.businessId));
    // A template still in Meta's review can't be sent from the business's number yet.
    const ownAccount = owners.get(job.businessId) ?? null;
    const own = ownAccount?.approved.has(templateName(outcome.send.kind)) ? ownAccount : null;
    if (!own && senderStatus().mode === "missing") {
      // Nothing to send with yet: leave it queued and say so on the dashboards.
      await release({ status: "pending", attempts: job.attempts - 1, reason: "sender_not_configured" });
      result.setupRequired = true;
      continue;
    }

    // Reminder credits pay for the platform number; Meta bills a business's own number directly.
    const metered = job.kind === "appointment_reminder" && !own;
    if (metered) {
      const [reserved] = await db.update(businesses).set({ reminderCredits: sql`${businesses.reminderCredits} - 1` })
        .where(and(eq(businesses.id, job.businessId), sql`${businesses.reminderCredits} > 0`)).returning({ id: businesses.id });
      if (!reserved) {
        await release({ status: "skipped", reason: "no_credits" });
        result.skipped++;
        continue;
      }
    }
    const sent = await sendTemplate(outcome.send, own);
    if (metered && !sent.ok) await db.update(businesses).set({ reminderCredits: sql`${businesses.reminderCredits} + 1` }).where(eq(businesses.id, job.businessId));
    if (sent.ok) {
      await release({ status: "sent", sentAt: now, provider: sent.provider, providerMessageId: sent.id, reason: null });
      await event("ok", undefined, { provider: sent.provider });
      result.sent++;
    } else if (sent.retryable && job.attempts < MAX_ATTEMPTS) {
      const backoff = Math.min(60, 2 ** job.attempts) * 60_000;
      await release({ status: "pending", reason: sent.code, dueAt: new Date(now.getTime() + backoff) });
      await event("failed", sent.code, { will_retry: "yes", sender: own ? "own" : "platform", ...(sent.detail ? { meta_error: sent.detail } : {}) });
      result.failed++;
    } else {
      await release({ status: "failed", reason: sent.code });
      await event("failed", sent.code, { sender: own ? "own" : "platform", ...(sent.detail ? { meta_error: sent.detail } : {}) });
      result.failed++;
    }
  }
  return result;
}

/* ---------- Kicks from busy pages ---------- */

const lastKick = new Map<string, number>();

/**
 * Runs due sends for one business at most every 20 s. Called after desk actions
 * and from the desk page, so turn alerts go out on time even between scheduler runs.
 */
export async function kickDispatch(businessId: string, force = false) {
  const t = Date.now();
  if (!force && t - (lastKick.get(businessId) ?? 0) < 20_000) return;
  lastKick.set(businessId, t);
  try {
    await dispatchDueJobs({ businessId, limit: 50 });
  } catch (err) {
    console.error("[whatsapp] dispatch failed", err);
  }
}

/** Counts for dashboards: pending by kind, sent and failed in the last day, sender and scheduler state. */
export async function messagingHealth(businessId?: string, now = new Date()) {
  const since = new Date(now.getTime() - 24 * 3_600_000);
  const scope = businessId ? eq(messageJobs.businessId, businessId) : undefined;
  const rows = await db
    .select({
      kind: messageJobs.kind,
      status: messageJobs.status,
      n: sql<number>`count(*)`.mapWith(Number),
    })
    .from(messageJobs)
    .where(and(scope, or(eq(messageJobs.status, "pending"), sql`${messageJobs.updatedAt} >= ${since.toISOString()}::timestamptz`)))
    .groupBy(messageJobs.kind, messageJobs.status);
  return { rows, sender: senderStatus() };
}

/** After the line changed (call, finish, delay, cancel): move pending turn alerts, then send what's due. */
export async function afterLineChange(b: Pick<Booking, "businessId" | "staffId" | "queueDate">) {
  if (!b.queueDate) return;
  try {
    await refreshTurnAlerts(b.businessId, resourceKeyOf(b.staffId), b.queueDate);
    await kickDispatch(b.businessId, true);
  } catch (err) {
    console.error("[whatsapp] line refresh failed", err);
  }
}

/**
 * The patient's switch on their booking page. Off records an opt-out for this
 * clinic (pending messages are then skipped); on removes it and queues what
 * is still useful. A STOP sent on WhatsApp can only be undone with START.
 */
export async function setPatientWhatsapp(token: string, on: boolean): Promise<{ error?: string }> {
  const booking = await db.query.bookings.findFirst({ where: eq(bookings.manageToken, token) });
  if (!booking) return { error: "Booking not found." };
  const client = await db.query.clients.findFirst({ where: eq(clients.id, booking.clientId) });
  if (!client?.phone) return { error: "There’s no phone number on this booking." };
  if (!on) {
    await db.transaction(async (tx) => {
      await tx.update(bookings).set({ whatsappOptIn: false }).where(eq(bookings.id, booking.id));
      const existing = await tx.query.whatsappOptOuts.findFirst({
        where: and(eq(whatsappOptOuts.phone, client.phone!), eq(whatsappOptOuts.businessId, booking.businessId)),
      });
      if (!existing) await tx.insert(whatsappOptOuts).values({ phone: client.phone!, businessId: booking.businessId, source: "booking_page" });
    });
    await recordBookingEvent(booking, "messaging.whatsapp_opted_out", { type: "client", id: booking.clientId }, { source: "booking_page" });
    return {};
  }
  const account = await db.query.businesses.findFirst({ where: eq(businesses.id, booking.businessId) });
  if (!account || account.suspendedAt || !hasTeam(account) || !account.clinicQueueEnabled || !booking.queueTicket) {
    return { error: "Queue alerts are unavailable for this booking." };
  }
  const global = await db.query.whatsappOptOuts.findFirst({
    where: and(eq(whatsappOptOuts.phone, client.phone), isNull(whatsappOptOuts.businessId)),
  });
  if (global) return { error: "You replied STOP on WhatsApp. Send START to us on WhatsApp to get messages again." };
  await db.transaction(async (tx) => {
    await tx
      .delete(whatsappOptOuts)
      .where(and(eq(whatsappOptOuts.phone, client.phone!), eq(whatsappOptOuts.businessId, booking.businessId)));
    await tx.update(bookings).set({ whatsappOptIn: true }).where(eq(bookings.id, booking.id));
  });
  await recordBookingEvent(booking, "messaging.whatsapp_opted_in", { type: "client", id: booking.clientId }, { source: "booking_page" });
  if (booking.status === "confirmed" && booking.queueTicket) {
    await scheduleForConfirmed(booking.id);
    await kickDispatch(booking.businessId, true);
  }
  return {};
}

/* ---------- Scheduler ---------- */

const SCHEDULER_STALE_MS = 10 * 60_000;

/**
 * Whether something calls /api/cron/messages: CRON_SECRET is set and a run
 * was recorded in the last 10 minutes. Turn alerts and follow-ups depend on it.
 */
export async function schedulerStatus(now = new Date()): Promise<{ ok: boolean; configured: boolean; lastRun: Date | null }> {
  const configured = !!process.env.CRON_SECRET;
  const [last] = await db
    .select({ at: activityEvents.occurredAt })
    .from(activityEvents)
    .where(eq(activityEvents.key, "job.messages.run"))
    .orderBy(sql`${activityEvents.occurredAt} desc`)
    .limit(1);
  const lastRun = last?.at ?? null;
  return { ok: configured && !!lastRun && now.getTime() - lastRun.getTime() < SCHEDULER_STALE_MS, configured, lastRun };
}

/** One scheduler run: send what's due and leave a heartbeat (counts only). */
export async function runMessageScheduler(now = new Date()) {
  const result = await dispatchDueJobs({ now, limit: 200 });
  await recordEventSafe({
    key: "job.messages.run",
    category: "system",
    actor: { type: "worker", id: "messages" },
    channel: "job",
    result: result.setupRequired ? "skipped" : "ok",
    reasonCode: result.setupRequired ? "sender_not_configured" : null,
    occurredAt: now,
    metadata: { ...result, sender: senderStatus().mode },
  });
  return result;
}

export async function scheduleAppointmentReminder(bookingId: string) {
  const b = await db.query.bookings.findFirst({ where: eq(bookings.id, bookingId) });
  if (!b?.reminderConsent || b.status !== "confirmed" || b.startAt.getTime() <= Date.now() + 3600_000) return;
  const lead = b.startAt.getTime() > Date.now() + 86400_000 ? 86400_000 : 3600_000;
  await enqueue(b, "appointment_reminder", new Date(b.startAt.getTime() - lead));
}

export type ManualReminderResult =
  | { ok: true; provider: string }
  | { ok: false; reason: string; detail?: string };

const MANUAL_GAP_MS = 10 * 60_000;

/**
 * Sends the appointment reminder template right now, for a CalBuz staff member.
 * Still needs the client's WhatsApp consent and no STOP; doesn't use the
 * business's reminder credits. Refuses a second send within 10 minutes.
 */
export async function sendReminderNow(bookingId: string, staffUserId: string, now = new Date()): Promise<ManualReminderResult> {
  const booking = await db.query.bookings.findFirst({ where: eq(bookings.id, bookingId) });
  if (!booking) return { ok: false, reason: "booking_missing" };
  const [business, client] = await Promise.all([
    db.query.businesses.findFirst({ where: eq(businesses.id, booking.businessId) }),
    db.query.clients.findFirst({ where: eq(clients.id, booking.clientId) }),
  ]);
  if (!business || business.suspendedAt || !client) return { ok: false, reason: "booking_missing" };
  const actor = { type: "staff" as const, id: staffUserId };
  const refuse = async (reason: string) => {
    await recordBookingEvent(booking, "messaging.whatsapp_reminder_staff", actor, { kind: "appointment_reminder" }, "skipped", reason);
    return { ok: false as const, reason };
  };
  if (booking.status !== "confirmed") return refuse(booking.status === "cancelled" ? "cancelled" : "not_confirmed");
  if (booking.startAt <= now) return refuse("stale");
  if (!client.phone) return refuse("no_phone");
  if (!booking.reminderConsent && !booking.whatsappOptIn) return refuse("no_consent");
  if (await isOptedOut(client.phone, business.id)) return refuse("opted_out");

  const recent = await db
    .select({ id: activityEvents.id })
    .from(activityEvents)
    .where(
      and(
        eq(activityEvents.key, "messaging.whatsapp_reminder_staff"),
        eq(activityEvents.targetId, booking.id),
        eq(activityEvents.result, "ok"),
        sql`${activityEvents.occurredAt} > ${new Date(now.getTime() - MANUAL_GAP_MS).toISOString()}::timestamptz`,
      ),
    )
    .limit(1);
  if (recent.length) return { ok: false, reason: "sent_recently" };

  const zone = business.timezone;
  const msg: TemplateMessage = {
    kind: "appointment_reminder",
    to: client.phone,
    body: [business.name, formatDate(booking.startAt, zone), formatTime(booking.startAt, zone) + " " + zone],
    buttonUrlSuffix: `b/${booking.manageToken}`,
  };
  const ownAccount = await businessSender(business.id);
  const own = ownAccount?.approved.has(templateName("appointment_reminder")) ? ownAccount : null;
  if (!own && senderStatus().mode === "missing") return refuse("sender_not_configured");
  const sent = await sendTemplate(msg, own);
  const sender = own ? "own" : "platform";
  if (sent.ok) {
    await recordBookingEvent(booking, "messaging.whatsapp_reminder_staff", actor, { kind: "appointment_reminder", provider: sent.provider, sender });
    return { ok: true, provider: sent.provider };
  }
  await recordBookingEvent(
    booking,
    "messaging.whatsapp_reminder_staff",
    actor,
    { kind: "appointment_reminder", sender, ...(sent.detail ? { meta_error: sent.detail } : {}) },
    "failed",
    sent.code,
  );
  return { ok: false, reason: sent.code, detail: sent.detail };
}
