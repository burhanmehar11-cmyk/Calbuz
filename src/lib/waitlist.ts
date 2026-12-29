import { dateKeyInZone, minutesInZone } from "./time";
import { en, msg, type T } from "./i18n";

/** The waiting list, minus the database: what someone asked for, and which open times suit them. Pure. */

export const DAY_PARTS = [
  { id: "any", label: msg("Any time"), hint: null, from: 0, to: 24 * 60 },
  { id: "morning", label: msg("Morning"), hint: msg("before 12 PM"), from: 0, to: 12 * 60 },
  { id: "afternoon", label: msg("Afternoon"), hint: msg("12 to 5 PM"), from: 12 * 60, to: 17 * 60 },
  { id: "evening", label: msg("Evening"), hint: msg("after 5 PM"), from: 17 * 60, to: 24 * 60 },
] as const;
export type DayPart = (typeof DAY_PARTS)[number]["id"];
export const DAY_PART_IDS = DAY_PARTS.map((p) => p.id) as [DayPart, ...DayPart[]];

/** Days and hours in the client's own time zone, or one exact time: a class that was full. */
export interface Wish {
  fromDate: string;
  toDate: string;
  partOfDay: DayPart;
  timezone: string;
  startAt: Date | null;
}

/** A time they know about: when they were emailed, and whether it has gone since (if it opens again, they hear again). */
export type Told = { start: string; at: string; gone?: true };

const HOUR = 3_600_000;
/** Emails to one person on the list, so that a day of many cancellations doesn't flood them. */
export const EMAILS_PER_HOUR = 3;
export const EMAILS_PER_DAY = 6;

/** Is this day one of theirs? Leaves out the time of day. */
export function onTheirDays(w: Wish, start: Date): boolean {
  if (w.startAt) return w.startAt.getTime() === start.getTime();
  const day = dateKeyInZone(start, w.timezone);
  return day >= w.fromDate && day <= w.toDate;
}

export function suits(w: Wish, start: Date): boolean {
  if (!onTheirDays(w, start)) return false;
  if (w.startAt) return true;
  const part = DAY_PARTS.find((p) => p.id === w.partOfDay) ?? DAY_PARTS[0];
  const minute = minutesInZone(start, w.timezone);
  return minute >= part.from && minute < part.to;
}

/** The open times that suit them, soonest first. */
export const suitable = (w: Wish, open: Iterable<string>) => [...new Set(open)].filter((s) => suits(w, new Date(s))).sort();

/**
 * Compares what's open for them now with what they know. `fresh` is what to tell them; `told` is their list with
 * times that have closed since marked as gone.
 */
export function compare(w: Wish & { told: Told[] }, open: Iterable<string>, now: Date): { fresh: string[]; told: Told[] } {
  const theirs = suitable(w, open);
  const isOpen = new Set(theirs);
  const told = stillToldOf(w.told, now).map((t) => (t.gone || isOpen.has(t.start) ? t : { ...t, gone: true as const }));
  const known = new Set(told.filter((t) => !t.gone).map((t) => t.start));
  return { fresh: theirs.filter((s) => !known.has(s)), told };
}

/** How many emails went out since a moment. One email can tell of several times. */
const emailsSince = (told: Told[], since: number) => new Set(told.filter((t) => Date.parse(t.at) > since).map((t) => t.at)).size;

export const mayTell = (told: Told[], now: Date) =>
  emailsSince(told, now.getTime() - HOUR) < EMAILS_PER_HOUR && emailsSince(told, now.getTime() - 24 * HOUR) < EMAILS_PER_DAY;

/** What's worth remembering: times still to come, and the last day's emails for the limit. */
export const stillToldOf = (told: Told[], now: Date) =>
  told.filter((t) => Date.parse(t.start) > now.getTime() || Date.parse(t.at) > now.getTime() - 24 * HOUR);

const PART_WORDS: Record<DayPart, string> = { any: msg("any time"), morning: msg("in the morning"), afternoon: msg("in the afternoon"), evening: msg("in the evening") };

/** "Tue, 5 Jan, 6:00 PM", or "Tue, 5 Jan to Sat, 9 Jan, in the morning". */
export function wishLabel(w: Wish, t: T = en): string {
  if (w.startAt) return `${t.date(w.startAt, w.timezone)}, ${t.time(w.startAt, w.timezone)}`;
  const days = w.fromDate === w.toDate ? t.dateKey(w.fromDate) : t("{first} to {last}", { first: t.dateKey(w.fromDate), last: t.dateKey(w.toDate) });
  return `${days}, ${t(PART_WORDS[w.partOfDay] ?? PART_WORDS.any)}`;
}
