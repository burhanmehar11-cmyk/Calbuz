import { addDaysToKey, dateKeyInZone, diffDays, isDateKey, minutesInZone, parseTimeToMinutes } from "./time";

/**
 * The booking assistant, minus the AI: turning "Friday afternoon" (days and hours the model read from
 * the conversation) into free times from the real calendar. Pure, so the rules are easy to test.
 */

/** What the page shows for one answer. */
export interface AssistantAnswer {
  reply: string;
  /** What the model is told it said. Never says whether times were free: it isn't told about calendars. */
  said: string;
  /** The service to link to when there are no times to show. */
  service: { slug: string; name: string } | null;
  times: { slug: string; name: string; staff: string | null; zone: string; later: boolean; days: OfferedDay[] } | null;
}
export type OfferedDay = { date: string; starts: string[] };

/** Days (in the visitor's zone) and minutes after midnight to look at. */
export type Wanted = { from: string; to: string; earliest: number; latest: number };

/** One line of the chat, as the browser sends it back with each question. */
export type ChatLine = { from: "visitor" | "assistant"; text: string };

export const MAX_TEXT = 500;
/** Lines sent along with a question: enough to follow the conversation. */
export const MAX_LINES = 11;
const MAX_DAYS = 14;
const MAX_TIMES = 8;

const minutes = (v: unknown) => (typeof v === "string" ? parseTimeToMinutes(v) : null);

/** Tidies what the model asked for: real dates, not in the past, two weeks at most, hours the right way round. */
export function readWanted(raw: { from?: unknown; to?: unknown; earliest?: unknown; latest?: unknown }, today: string): Wanted {
  const from = isDateKey(raw.from) && raw.from > today ? raw.from : today;
  let to = isDateKey(raw.to) && raw.to >= from ? raw.to : from;
  if (diffDays(from, to) >= MAX_DAYS) to = addDaysToKey(from, MAX_DAYS - 1);
  let earliest = minutes(raw.earliest) ?? 0;
  let latest = minutes(raw.latest) ?? 1439;
  if (earliest > latest) [earliest, latest] = [0, 1439];
  return { from, to, earliest, latest };
}

/** The free starts that fit, by the date and time they have in the visitor's zone. */
export function fitting(starts: string[], zone: string, w: Wanted): OfferedDay[] {
  const days = new Map<string, string[]>();
  for (const start of [...starts].sort()) {
    const at = new Date(start);
    const date = dateKeyInZone(at, zone);
    const minute = minutesInZone(at, zone);
    if (date < w.from || date > w.to || minute < w.earliest || minute > w.latest) continue;
    days.set(date, [...(days.get(date) ?? []), start]);
  }
  return [...days].map(([date, list]) => ({ date, starts: list }));
}

/** Up to n items spread over the list, keeping the first and last. */
export function spread<T>(list: T[], n: number): T[] {
  if (list.length <= n) return list;
  if (n <= 1) return list.slice(0, 1);
  return Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))]);
}

/** A few times worth showing: at most three days, with the times of each day spread out. */
export function offer(days: OfferedDay[]): OfferedDay[] {
  const first = days.slice(0, 3);
  const each = first.length === 1 ? MAX_TIMES : first.length === 2 ? 4 : 3;
  return first.map((d) => ({ date: d.date, starts: spread(d.starts, each) }));
}
