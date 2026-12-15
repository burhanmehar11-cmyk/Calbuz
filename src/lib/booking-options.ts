import type { Service } from "@/db/schema";
import { addDaysToKey, dateKeyInZone, minutesInZone, zonedToUtc } from "./time";

// Keep the host's local time across daylight saving changes. Skip no dates silently.
export function weeklyStarts(start: Date, count: number, zone: string) {
  const day = dateKeyInZone(start, zone);
  const minute = minutesInZone(start, zone);
  const starts = [start];
  for (let index = 1; index < count; index++) {
    const key = addDaysToKey(day, 7 * index);
    const next = zonedToUtc(key, minute, zone);
    if (minutesInZone(next, zone) !== minute || dateKeyInZone(next, zone) !== key) return null;
    starts.push(next);
  }
  return starts;
}

export function discountedPrice(
  service: Pick<Service, "couponCode" | "couponPercent" | "depositMinor" | "priceMinor">,
  code: string,
) {
  if (
    !code.trim() ||
    code.trim().toUpperCase() !== service.couponCode ||
    !service.couponPercent ||
    service.depositMinor
  )
    return null;
  return Math.max(1, Math.round((service.priceMinor * (100 - service.couponPercent)) / 100));
}

export function rotateAfter<T extends { id: string | null }>(resources: T[], last: string | null) {
  const offset = resources.findIndex((s) => s.id === last) + 1;
  return [...resources.slice(offset), ...resources.slice(0, offset)];
}
