import { addDaysToKey, dateKeyInZone, diffDays, isDateKey } from "./time";

/**
 * Reporting ranges for the admin console. Boundaries are whole UTC days,
 * half-open [from, to); the comparison period is the same length, just before.
 */
export const RANGE_PRESETS = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "7d", label: "Last 7 days" },
  { id: "30d", label: "Last 30 days" },
  { id: "90d", label: "Last 90 days" },
] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number]["id"] | "custom";

export interface ReportRange {
  preset: RangePreset;
  /** First and last UTC date in the range (inclusive), as YYYY-MM-DD. */
  firstDay: string;
  lastDay: string;
  from: Date;
  to: Date;
  prevFrom: Date;
  prevTo: Date;
  days: number;
  label: string;
}

const utcStart = (key: string) => new Date(`${key}T00:00:00.000Z`);

export function parseRange(sp: { range?: unknown; from?: unknown; to?: unknown }, now: Date): ReportRange {
  const today = dateKeyInZone(now, "UTC");
  let preset: RangePreset = "7d";
  let firstDay = addDaysToKey(today, -6);
  let lastDay = today;

  if (sp.range === "custom" && isDateKey(sp.from) && isDateKey(sp.to) && diffDays(sp.from, sp.to) >= 0) {
    preset = "custom";
    firstDay = sp.from > today ? today : sp.from;
    // At most a year, and never past today.
    lastDay = diffDays(sp.to, today) < 0 ? today : sp.to;
    if (diffDays(firstDay, lastDay) > 365) firstDay = addDaysToKey(lastDay, -365);
  } else if (sp.range === "today") {
    preset = "today";
    firstDay = today;
  } else if (sp.range === "yesterday") {
    preset = "yesterday";
    firstDay = lastDay = addDaysToKey(today, -1);
  } else if (sp.range === "30d" || sp.range === "90d") {
    preset = sp.range;
    firstDay = addDaysToKey(today, sp.range === "30d" ? -29 : -89);
  }

  const days = diffDays(firstDay, lastDay) + 1;
  const from = utcStart(firstDay);
  const to = utcStart(addDaysToKey(lastDay, 1));
  const prevFrom = utcStart(addDaysToKey(firstDay, -days));
  const fmt = (key: string) =>
    new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(utcStart(key));
  return {
    preset,
    firstDay,
    lastDay,
    from,
    to,
    prevFrom,
    prevTo: from,
    days,
    label: days === 1 ? fmt(firstDay) : `${fmt(firstDay)} – ${fmt(lastDay)}`,
  };
}

/** Query-string fragment that keeps the current range on links. */
export function rangeQuery(range: ReportRange): string {
  return range.preset === "custom"
    ? `range=custom&from=${range.firstDay}&to=${range.lastDay}`
    : `range=${range.preset}`;
}

/** Every UTC day key in the range, for charts. */
export function rangeDays(range: ReportRange): string[] {
  return Array.from({ length: range.days }, (_, i) => addDaysToKey(range.firstDay, i));
}

/** Change against the previous period, as text: "+6" or "+11.8%"; null when there is nothing to compare. */
export function changeLabel(current: number, previous: number, mode: "count" | "percent"): string | null {
  if (mode === "count") {
    const d = current - previous;
    return `${d > 0 ? "+" : ""}${d}`;
  }
  if (previous === 0) return null;
  const pct = ((current - previous) / previous) * 100;
  return `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`;
}
