import { hostLabel } from "./hosts";

/** Rules for the copies of booking emails that colleagues get. Pure: no I/O. */

/** People one business can add. */
export const MAX_COPIES = 10;
/** People a business may ask in a day. A new page, which could be anyone's, may ask a few in all. */
export const ASKS_PER_DAY = 10;
export const ASKS_WHEN_NEW = 3;
/** Times one person may be asked, at least a day apart. */
export const ASKS_PER_PERSON = 3;
const DAY = 24 * 3_600_000;

/** Which bookings: null = all of them. */
export type CopyScope = { serviceIds: string[] | null; staffIds: string[] | null };

export const wantsCopy = (scope: CopyScope, booking: { serviceId: string; staffIds: string[] }) =>
  (scope.serviceIds?.includes(booking.serviceId) ?? true) && (scope.staffIds?.some((id) => booking.staffIds.includes(id)) ?? true);

export const mayAskAgain = (c: { status: string; asks: number; askedAt: Date }, now: Date) =>
  c.status === "asked" && c.asks < ASKS_PER_PERSON && now.getTime() - c.askedAt.getTime() >= DAY;

type Named = { id: string; name: string };
const chosen = (ids: string[] | null, from: Named[]) => ids && from.filter((x) => ids.includes(x.id)).map((x) => x.name);
const either = new Intl.ListFormat("en-GB", { type: "disjunction" });

/** "All bookings", "Colour and Cut", "Colour with Ana or Ben". */
export function scopeLabel(scope: CopyScope, services: Named[], staff: Named[]): string {
  const what = chosen(scope.serviceIds, services);
  const who = chosen(scope.staffIds, staff);
  if (what?.length === 0 || who?.length === 0) return "No bookings: what was chosen is no longer there";
  if (!what && !who) return "All bookings";
  return `${what ? hostLabel(what) : "All bookings"}${who ? ` with ${either.format(who)}` : ""}`;
}
