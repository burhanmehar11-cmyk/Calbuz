import type { Booking, Service } from "@/db/schema";

type Priced = Pick<Booking, "totalMinor" | "packageSize" | "discountedTotal" | "amountDueMinor">;

/**
 * What a booking costs in all: the service after any discount, and its extras. Saved when it's made. Bookings from
 * before that was saved fall back to the service's price today, unless they asked for a price of their own.
 */
export function bookingTotal(b: Priced, service: Pick<Service, "priceMinor">): number {
  if (b.totalMinor !== null) return b.totalMinor;
  return b.packageSize || b.discountedTotal !== null ? b.amountDueMinor : Math.max(service.priceMinor, b.amountDueMinor);
}

/** Is what the client is asked to pay a deposit, with the rest to pay later? */
export const isDeposit = (b: Priced, service: Pick<Service, "priceMinor">) => b.amountDueMinor < bookingTotal(b, service);
