import "server-only";
import { and, asc, eq, gt, gte, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import type { DbLike, Tx } from "@/db/create";
import { bookings, giftCardEntries, giftCards, type Booking, type Business, type GiftCard, type Service } from "@/db/schema";
import { bookingTotal } from "@/lib/booking-price";
import { giftPart, giftState, withGift, withoutGift } from "@/lib/gift-cards";
import { dateKeyInZone, formatDay } from "@/lib/time";

/**
 * Money between gift cards and bookings. Every move is an entry on the card, so its history always adds up. Cards are
 * locked after bookings, and always in the same order, so that two moves at once can't wait for each other.
 */

/** Can one of this business's cards still pay for something? Then clients are asked for a code. */
export async function takesGiftCards(business: Pick<Business, "id" | "timezone">, now = new Date()): Promise<boolean> {
  const [card] = await db
    .select({ id: giftCards.id })
    .from(giftCards)
    .where(
      and(
        eq(giftCards.businessId, business.id),
        eq(giftCards.status, "active"),
        gt(giftCards.balanceMinor, 0),
        or(isNull(giftCards.endsOn), gte(giftCards.endsOn, dateKeyInZone(now, business.timezone))),
      ),
    )
    .limit(1);
  return !!card;
}

/** The card behind a code when it can pay here today, or why it can't, for whoever typed it. */
export async function cardToSpend(conn: DbLike, business: Business, code: string | null, { lock = false, now = new Date() } = {}): Promise<GiftCard | { error: string }> {
  const query = conn.select().from(giftCards).where(and(eq(giftCards.businessId, business.id), eq(giftCards.code, code ?? ""))).limit(1);
  const [card] = await (lock ? query.for("update") : query);
  switch (card && giftState(card, dateKeyInZone(now, business.timezone))) {
    case "active":
      return card.currency === business.currency ? card : { error: `This gift card is in ${card.currency}. Please ask ${business.name} how to use it.` };
    case "ordered":
      return { error: `This gift card isn’t ready yet. It works once ${business.name} has the payment for it.` };
    case "used":
      return { error: "There’s nothing left on this gift card." };
    case "over":
      return { error: `This gift card could be used until ${formatDay(card.endsOn!)}. Please ask ${business.name}.` };
    default:
      return { error: "We don’t know this gift card code. Please check it." };
  }
}

/** Pays for these bookings with a locked card, one after the other, as far as it goes. */
export async function payWithCard(tx: Tx, card: GiftCard, visits: { booking: Booking; total: number }[]): Promise<{ bookings: Booking[]; used: number }> {
  let left = card.balanceMinor;
  const after: Booking[] = [];
  for (const { booking, total } of visits) {
    const part = giftPart(left, total, booking.amountPaidMinor);
    if (!part) {
      after.push(booking);
      continue;
    }
    left -= part;
    const [row] = await tx.update(bookings).set(withGift(booking, total, part)).where(eq(bookings.id, booking.id)).returning();
    await tx.insert(giftCardEntries).values({ cardId: card.id, bookingId: booking.id, kind: "used", amountMinor: -part });
    after.push(row);
  }
  const used = card.balanceMinor - left;
  if (used) await tx.update(giftCards).set({ balanceMinor: left }).where(eq(giftCards.id, card.id));
  return { bookings: after, used };
}

/** Puts what gift cards paid for this booking back on them. Answers with the booking as it is then. */
export async function giveBack(tx: Tx, booking: Booking, business: Pick<Business, "allowPayAtVisit">, service: Pick<Service, "priceMinor">): Promise<Booking> {
  if (!booking.giftMinor) return booking;
  const paid = await tx
    .select({ cardId: giftCardEntries.cardId, sum: sql<number>`-sum(${giftCardEntries.amountMinor})`.mapWith(Number) })
    .from(giftCardEntries)
    .where(eq(giftCardEntries.bookingId, booking.id))
    .groupBy(giftCardEntries.cardId)
    .orderBy(asc(giftCardEntries.cardId));
  for (const { cardId, sum } of paid) {
    if (sum <= 0) continue;
    await tx.update(giftCards).set({ balanceMinor: sql`${giftCards.balanceMinor} + ${sum}` }).where(eq(giftCards.id, cardId));
    await tx.insert(giftCardEntries).values({ cardId, bookingId: booking.id, kind: "returned", amountMinor: sum });
  }
  const atVisit = business.allowPayAtVisit || booking.source === "walk_in" || booking.source === "phone";
  const [row] = await tx.update(bookings).set(withoutGift(booking, bookingTotal(booking, service), atVisit)).where(eq(bookings.id, booking.id)).returning();
  return row;
}

/**
 * Does a booking that's now off give a gift card its money back? The first visit of a package that was confirmed
 * doesn't: the card bought all its sessions, and the others can still be booked.
 */
export const givesBack = (before: Pick<Booking, "giftMinor" | "packageSize" | "status">) =>
  before.giftMinor > 0 && !(before.packageSize && before.status !== "pending_approval");

/** What this booking put back on gift cards since then, and whether they can still be used. */
export async function returnedSince(bookingId: string, since: Date, timezone: string, now = new Date()): Promise<{ amountMinor: number; usable: boolean } | null> {
  const rows = await db
    .select({ amount: giftCardEntries.amountMinor, card: { status: giftCards.status, balanceMinor: giftCards.balanceMinor, endsOn: giftCards.endsOn } })
    .from(giftCardEntries)
    .innerJoin(giftCards, eq(giftCards.id, giftCardEntries.cardId))
    .where(
      and(
        eq(giftCardEntries.bookingId, bookingId),
        eq(giftCardEntries.kind, "returned"),
        // Not a card the business took off before that. The two clocks may differ a little.
        gte(giftCardEntries.createdAt, new Date(since.getTime() - 60_000)),
      ),
    );
  const today = dateKeyInZone(now, timezone);
  return rows.length ? { amountMinor: rows.reduce((sum, r) => sum + r.amount, 0), usable: rows.every((r) => giftState(r.card, today) === "active") } : null;
}

/** The same for a booking that was cancelled. */
export const returnedByCancelling = async (booking: Pick<Booking, "id" | "cancelledAt">, timezone: string) =>
  booking.cancelledAt ? returnedSince(booking.id, booking.cancelledAt, timezone) : null;
