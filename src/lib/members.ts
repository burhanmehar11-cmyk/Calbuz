import type { Service } from "@/db/schema";
import { dateKeyInZone, zonedToUtc } from "./time";

export type MemberPerk = "free" | "discount";
type Perks = Pick<Service, "priceMinor" | "depositMinor" | "memberDiscountPercent" | "memberFreePerQuarter">;

/** The calendar quarter (in the business's time zone) that `at` falls in: [start, end). */
export function quarterOf(at: Date, timeZone: string) {
  const [y, m] = dateKeyInZone(at, timeZone).split("-").map(Number);
  const first = Math.floor((m - 1) / 3) * 3 + 1;
  const key = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}-01`;
  const next = first + 3 > 12 ? key(y + 1, 1) : key(y, first + 3);
  return { start: zonedToUtc(key(y, first), 0, timeZone), end: zonedToUtc(next, 0, timeZone), label: `Q${(first + 2) / 3} ${y}` };
}

/**
 * What a member pays for one booking. Free bookings come first while the member has some left this
 * quarter (`usedFree`), then the discount. Services with a deposit keep their normal price.
 */
export function memberPrice(service: Perks, usedFree: number): { perk: MemberPerk | null; totalMinor: number } {
  const freeLeft = Math.max(0, (service.memberFreePerQuarter ?? 0) - usedFree);
  if (freeLeft > 0) return { perk: "free", totalMinor: 0 };
  const pct = service.memberDiscountPercent ?? 0;
  if (pct > 0 && service.priceMinor > 0 && !service.depositMinor)
    return { perk: "discount", totalMinor: Math.max(0, Math.round((service.priceMinor * (100 - pct)) / 100)) };
  return { perk: null, totalMinor: service.priceMinor };
}

export const MEMBER_TOKEN = /^[A-Za-z0-9_-]{20,64}$/;
