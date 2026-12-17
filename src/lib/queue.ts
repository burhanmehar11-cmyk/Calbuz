import { addDaysToKey, dateKeyInZone, minutesInZone, zonedToUtc } from "./time";

/**
 * Clinic queue arithmetic. Pure, so the patient page, the desk and the
 * WhatsApp scheduler all agree on the same numbers.
 *
 * The line for one doctor and day is every confirmed ticket that is waiting,
 * in order of scheduled time (walk-ins are booked at the time they arrive),
 * ticket number breaking ties. The patient being seen counts among those ahead.
 *
 * Estimated start for a waiting patient:
 *   max(their scheduled time, now + time left in the current visit
 *                              + the visits of everyone waiting ahead)
 *   + the delay the desk added ("+10 min").
 */

export const MINUTE = 60_000;
/** Turn alert: sent once, when the live estimate first reaches this. */
export const TURN_ALERT_MINUTES = 15;
/** A minute of slack so a scheduler tick just before the mark still sends. */
const TURN_ALERT_SLACK_MS = 60_000;

export type LineStatus = "waiting" | "serving" | "completed" | "no_show";

export interface LineEntry {
  id: string;
  ticket: number;
  startAt: Date;
  endAt: Date;
  status: LineStatus;
  calledAt: Date | null;
}

export interface QueueView {
  /** Ticket being seen, if any. */
  serving: LineEntry | null;
  /** Waiting tickets in line order. */
  waiting: LineEntry[];
  completed: LineEntry[];
  noShows: LineEntry[];
}

const visitMs = (e: Pick<LineEntry, "startAt" | "endAt">) => Math.max(0, e.endAt.getTime() - e.startAt.getTime());

export function lineOrder(a: LineEntry, b: LineEntry) {
  return a.startAt.getTime() - b.startAt.getTime() || a.ticket - b.ticket;
}

export function buildView(entries: LineEntry[]): QueueView {
  const serving = entries
    .filter((e) => e.status === "serving")
    .sort((a, b) => (b.calledAt?.getTime() ?? 0) - (a.calledAt?.getTime() ?? 0))[0] ?? null;
  return {
    serving,
    waiting: entries.filter((e) => e.status === "waiting").sort(lineOrder),
    completed: entries.filter((e) => e.status === "completed").sort((a, b) => a.ticket - b.ticket),
    noShows: entries.filter((e) => e.status === "no_show").sort((a, b) => a.ticket - b.ticket),
  };
}

/** Time left in the current visit (0 when it has run over or nobody is being seen). */
export function remainingCurrentMs(view: QueueView, now: Date): number {
  const s = view.serving;
  if (!s) return 0;
  const started = s.calledAt?.getTime() ?? now.getTime();
  return Math.max(0, started + visitMs(s) - now.getTime());
}

export interface Position {
  status: "waiting" | "called" | "completed" | "no_show" | "not_in_line";
  /** People before this patient, counting the one being seen. */
  ahead: number;
  /** When this patient should expect to be called (null unless waiting). */
  estimatedStart: Date | null;
  /**
   * Why the estimate isn't counting down on its own: "idle" when nobody is
   * being seen, "overrun" when the current visit has gone past its length.
   * Then the estimate moves with the clock, so a countdown would just loop.
   */
  hold: "idle" | "overrun" | null;
}

export function positionOf(view: QueueView, id: string, now: Date, delayMinutes: number): Position {
  if (view.serving?.id === id) return { status: "called", ahead: 0, estimatedStart: null, hold: null };
  if (view.completed.some((e) => e.id === id)) return { status: "completed", ahead: 0, estimatedStart: null, hold: null };
  if (view.noShows.some((e) => e.id === id)) return { status: "no_show", ahead: 0, estimatedStart: null, hold: null };
  const index = view.waiting.findIndex((e) => e.id === id);
  if (index < 0) return { status: "not_in_line", ahead: 0, estimatedStart: null, hold: null };

  const before = view.waiting.slice(0, index);
  const me = view.waiting[index];
  const remaining = remainingCurrentMs(view, now);
  const queueBased = now.getTime() + remaining + before.reduce((sum, e) => sum + visitMs(e), 0);
  const estimate = Math.max(queueBased, me.startAt.getTime()) + Math.max(0, delayMinutes) * MINUTE;
  // Pinned to "now" only when the line decides it and no visit is counting down.
  const floating = queueBased > me.startAt.getTime() && remaining === 0;
  return {
    status: "waiting",
    ahead: before.length + (view.serving ? 1 : 0),
    estimatedStart: new Date(estimate),
    hold: floating ? (view.serving ? "overrun" : "idle") : null,
  };
}

/** Whole minutes until the estimate, never negative. */
export function waitMinutes(estimatedStart: Date, now: Date): number {
  return Math.max(0, Math.round((estimatedStart.getTime() - now.getTime()) / MINUTE));
}

/** When a turn alert should go: as the estimate reaches 15 minutes (now, if it already has). */
export function turnAlertDue(estimatedStart: Date, now: Date): Date {
  return new Date(Math.max(now.getTime(), estimatedStart.getTime() - TURN_ALERT_MINUTES * MINUTE));
}

/** The recheck right before sending: is the estimate (still) within about 15 minutes? */
export function turnAlertReady(estimatedStart: Date, now: Date): boolean {
  return estimatedStart.getTime() - now.getTime() <= TURN_ALERT_MINUTES * MINUTE + TURN_ALERT_SLACK_MS;
}

/**
 * The follow-up message time: `days` after the visit was completed, at the same
 * local time of day, kept inside 9:00–20:00 in the clinic's time zone.
 */
export function followUpDueAt(completedAt: Date, days: number, timeZone: string): Date {
  const localDay = dateKeyInZone(completedAt, timeZone);
  const minute = Math.min(20 * 60, Math.max(9 * 60, minutesInZone(completedAt, timeZone)));
  return zonedToUtc(addDaysToKey(localDay, days), minute, timeZone);
}

/** "14:00", or "1:05:00" past an hour: the countdown on the patient's phone. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export const FOLLOW_UP_PRESETS = [3, 7, 14, 30] as const;
