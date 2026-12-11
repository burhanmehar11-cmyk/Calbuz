import type { DbLike as Db } from "./create";
import { holidays, weeklyHours } from "./schema";
import { upcomingHolidays } from "@/lib/holidays";

/** Monday–Saturday, 10 AM – 8 PM: a common default for local service businesses. */
export const DEFAULT_WEEKLY_HOURS = [1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  startMinute: 10 * 60,
  endMinute: 20 * 60,
}));

/** Opening hours and the country's public holidays for a new business. */
export async function setupBusinessDefaults(db: Db, businessId: string, todayKey: string, country: string) {
  await db
    .insert(weeklyHours)
    .values(DEFAULT_WEEKLY_HOURS.map((h) => ({ ...h, businessId, staffId: null })));

  const presets = upcomingHolidays(country, todayKey);
  if (presets.length > 0) {
    await db
      .insert(holidays)
      .values(presets.map((h) => ({ businessId, date: h.date, name: h.name, confirmed: h.confirmed })))
      .onConflictDoNothing();
  }
}
