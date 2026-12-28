import { TZDate } from "@date-fns/tz";

/**
 * Time helpers. A "date key" is a local calendar date in the business's
 * time zone, written YYYY-MM-DD. Minutes are minutes since local midnight.
 */

export const DEFAULT_TIMEZONE = "Asia/Karachi";

const pad = (n: number) => String(n).padStart(2, "0");

/** The local date key for an instant in a time zone. */
export function dateKeyInZone(instant: Date, timeZone: string): string {
  const d = new TZDate(instant.getTime(), timeZone);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Minutes since local midnight for an instant in a time zone. */
export function minutesInZone(instant: Date, timeZone: string): number {
  const d = new TZDate(instant.getTime(), timeZone);
  return d.getHours() * 60 + d.getMinutes();
}

export function parseDateKey(key: string): { y: number; m: number; d: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) throw new Error(`Invalid date key: ${key}`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const { y, m, d } = parseDateKey(value);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** The instant for a local date + minutes-after-midnight in a time zone. */
export function zonedToUtc(dateKey: string, minutes: number, timeZone: string): Date {
  const { y, m, d } = parseDateKey(dateKey);
  const tzDate = new TZDate(y, m - 1, d, Math.floor(minutes / 60), minutes % 60, timeZone);
  return new Date(tzDate.getTime());
}

/** Adds whole days to a date key (calendar arithmetic, no time zone involved). */
export function addDaysToKey(key: string, days: number): string {
  const { y, m, d } = parseDateKey(key);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOfKey(key: string): number {
  const { y, m, d } = parseDateKey(key);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Days from `a` to `b` (b - a). */
export function diffDays(a: string, b: string): number {
  const pa = parseDateKey(a);
  const pb = parseDateKey(b);
  return Math.round(
    (Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86_400_000,
  );
}

/* ---------- Display formatting (brand rules: "3:00 PM", "Tue, 15 Dec") ---------- */

/** "3:00 PM" */
/** "December 2026". */
export const formatMonth = (instant: Date, timeZone: string) => new Intl.DateTimeFormat("en-US", { timeZone, month: "long", year: "numeric" }).format(instant);

/** "45 min", "1 hour", "1 h 15 min". */
export function lengthLabel(minutes: number): string {
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  return !h ? `${m} min` : m ? `${h} h ${m} min` : `${h} hour${h === 1 ? "" : "s"}`;
}

export function formatTime(instant: Date, timeZone: string, hour12 = true): string {
  return new Intl.DateTimeFormat(hour12 ? "en-US" : "en-GB", {
    hour: hour12 ? "numeric" : "2-digit",
    minute: "2-digit",
    hour12,
    timeZone,
  }).format(instant);
}

/** "3:00 PM" from minutes since midnight. */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const suffix = h >= 12 && h < 24 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(m)} ${suffix}`;
}

/** "Tue, 15 Dec" */
export function formatDate(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("weekday")}, ${get("day")} ${get("month")}`;
}

/** "Tue, 15 Dec" for a date key. */
export function formatDateKey(key: string): string {
  return formatDate(zonedToUtc(key, 12 * 60, "UTC"), "UTC");
}

/** "15 December 2027" for a date key: a day that can be years away. */
export const formatDay = (key: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(zonedToUtc(key, 12 * 60, "UTC"));

/** Short pieces for the mobile date strip: { weekday: "Tue", day: "15", month: "Dec" } */
export function dateKeyParts(key: string) {
  const instant = zonedToUtc(key, 12 * 60, "UTC");
  const fmt = (opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "UTC" }).format(instant);
  return { weekday: fmt({ weekday: "short" }), day: fmt({ day: "numeric" }), month: fmt({ month: "short" }) };
}

/** Parses "15:30" or "3:30 PM" into minutes since midnight. */
export function parseTimeToMinutes(value: string): number | null {
  const v = value.trim().toUpperCase();
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/.exec(v);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (min > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    if (m[3] === "AM") h = h === 12 ? 0 : h;
    else h = h === 12 ? 12 : h + 12;
  } else if (h > 24 || (h === 24 && min > 0)) {
    return null;
  }
  return h * 60 + min;
}

/** "15:30" for <input type="time"> */
export function minutesToInputValue(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** "Karachi, UTC+5" for a zone at a given moment (the offset can change with daylight saving). */
export function zoneLabel(instant: Date, timeZone: string): string {
  const city = (timeZone.split("/").pop() ?? timeZone).replace(/_/g, " ");
  const offset =
    new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset" })
      .formatToParts(instant)
      .find((p) => p.type === "timeZoneName")?.value ?? "";
  const utc = offset === "GMT" || offset === "" ? "UTC" : offset.replace("GMT", "UTC");
  return `${city}, ${utc}`;
}

/** "Wednesday, January 13, 2027": the full date for confirmations. */
export function formatLongDate(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone,
  }).format(instant);
}
