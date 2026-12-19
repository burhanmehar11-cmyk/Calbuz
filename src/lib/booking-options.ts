import type { Business, Service } from "@/db/schema";
import { hasPro } from "./access";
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

/**
 * The lengths a client can pick for a service, shortest first. The main length
 * is always one; extra ones are a Pro feature for 1:1 services.
 */
export function durationChoices(
  service: Pick<Service, "durationMinutes" | "durationOptions" | "kind">,
  business: Pick<Business, "plan" | "trialEndsAt">,
): number[] {
  const extra = service.kind === "one_on_one" && hasPro(business) ? (service.durationOptions ?? []) : [];
  return [...new Set([service.durationMinutes, ...extra])].filter((m) => m >= 5 && m <= 720).sort((a, b) => a - b);
}
