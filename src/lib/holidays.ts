import Holidays from "date-holidays";

/**
 * Public holiday presets for any country (date-holidays data).
 *
 * Islamic holidays depend on moon sighting, so they ship with
 * `confirmed: false`; the owner confirms or moves them once announced.
 */

export interface HolidayPreset {
  date: string;
  name: string;
  confirmed: boolean;
}

const LUNAR = /eid|ramadan|ashura|muharram|mawlid|milad|islamic|hijri|sacrifice|isra|arafat|al-adha|al-fitr/i;

export function countryHolidays(country: string, year: number): HolidayPreset[] {
  let hd: Holidays;
  try {
    hd = new Holidays(country, { languages: ["en"], types: ["public"] });
  } catch {
    return [];
  }
  const list = hd.getHolidays(year, "en") || [];
  const seen = new Set<string>();
  const out: HolidayPreset[] = [];
  for (const h of list) {
    if (h.type !== "public") continue;
    const date = h.date.slice(0, 10);
    const key = `${date}|${h.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ date, name: h.name, confirmed: !LUNAR.test(h.name) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Presets from today through the end of next year. */
export function upcomingHolidays(country: string, todayKey: string): HolidayPreset[] {
  const year = Number(todayKey.slice(0, 4));
  return [...countryHolidays(country, year), ...countryHolidays(country, year + 1)].filter(
    (h) => h.date >= todayKey,
  );
}
