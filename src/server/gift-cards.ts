import "server-only";
import { randomInt } from "node:crypto";
import { after } from "next/server";
import { and, asc, count, desc, eq, gt, gte, ilike, inArray, isNotNull, isNull, lt, max, or, sql } from "drizzle-orm";
import { db } from "@/db";
import type { Tx } from "@/db/create";
import { activityEvents, bookings, businesses, clients, giftCardEntries, giftCards, services, users, type Booking, type Business, type GiftCard } from "@/db/schema";
import { effectiveBusiness } from "@/lib/access";
import { bookingTotal } from "@/lib/booking-price";
import { cleanGiftCode, GIFT_LETTERS, giftOffered, giftRef, giftState, monthsLater, ORDER_DAYS, otherAmounts, payWords, readGiftAmount } from "@/lib/gift-cards";
import type { ShellRow } from "@/lib/email-shell";
import type { T } from "@/lib/i18n";
import { formatMoney, MAX_MONEY } from "@/lib/money";
import { randomToken } from "@/lib/password";
import { siteUrl } from "@/lib/seo";
import { dateKeyInZone, formatDay } from "@/lib/time";
import { recordEventSafe } from "./activity";
import { clientLayout, ownerLayout, sendGiftReturnedEmail, sendMail } from "./email";
import { emailWords } from "./email-language";
import { cardToSpend, giveBack, payWithCard } from "./gift-money";
import { canInviteGuests } from "./guest-access";
import { clientUrl } from "./messages";
import { notify } from "./notifications";
import { listMethods } from "./payments/manual";

/**
 * Gift cards (Pro). Someone orders one on the booking page and pays the business the way it takes money. Once the
 * business says it has the money, the card works and is emailed. The business can make cards itself too. Selling needs
 * Pro; cards that are out there keep working on Free, because people paid for them.
 */

/** Orders one address can leave unpaid with a business, and orders one visitor can make in an hour. */
const UNPAID_PER_EMAIL = 3;
const ORDERS_PER_HOUR = 10;
/** Cards a business can email by hand in a day. Orders people pay for don't count. */
const SENT_BY_HAND_PER_DAY = 50;
const DAY = 86_400_000;

type Result = { ok: string } | { error: string };
type Actor = { type: "user" | "client" | "worker" | "system"; id?: string };

const money = (card: Pick<GiftCard, "currency">, minor: number) => formatMoney(minor, card.currency);
const pageOf = (business: Business, card: Pick<GiftCard, "token">) => clientUrl(business, `/g/${card.token}`);
const owned = (businessId: string, id: string) => and(eq(giftCards.id, id), eq(giftCards.businessId, businessId));

const record = (card: GiftCard, key: string, actor: Actor, metadata: Record<string, string | number | boolean | null> = {}) =>
  recordEventSafe({
    key: `gift_card.${key}`, category: "billing", businessId: card.businessId, actor, target: { type: "gift_card", id: card.id },
    channel: actor.type === "worker" ? "job" : "web", result: "ok", metadata: { number: card.number, currency: card.currency, ...metadata },
  });

/** Runs once the visitor has their answer. A failure is only logged: the daily job sends cards that didn't go out. */
const later = (what: string, job: () => Promise<unknown>) =>
  after(async () => {
    try {
      await job();
    } catch (err) {
      console.error(`[gift-cards] ${what} failed`, err);
    }
  });

/* ---------- New cards ---------- */

const newCode = () => cleanGiftCode(Array.from({ length: 12 }, () => GIFT_LETTERS[randomInt(GIFT_LETTERS.length)]).join(""))!;

/** Numbers are given out one at a time and never twice, so a payment that comes late still names one card. */
async function addCard(tx: Tx, values: Omit<typeof giftCards.$inferInsert, "number" | "code" | "token">): Promise<GiftCard> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`gift_cards:${values.businessId}`}))`);
  const [{ last }] = await tx.select({ last: max(giftCards.number) }).from(giftCards).where(eq(giftCards.businessId, values.businessId));
  const [card] = await tx.insert(giftCards).values({ ...values, number: (last ?? 1000) + 1, code: newCode(), token: randomToken(24) }).returning();
  return card;
}

export type GiftOrder = {
  amountMinor: number;
  buyerName: string;
  buyerEmail: string;
  recipientName: string | null;
  recipientEmail: string | null;
  message: string | null;
  /** The language of the page they ordered on. */
  language: string | null;
  visitor: string;
};

/** Someone orders a card on the booking page. It works once the business has its money. */
export async function orderGiftCard(business: Business, order: GiftOrder, now = new Date()): Promise<{ card: GiftCard } | { error: string }> {
  const offer = business.giftCards;
  if (!offer?.selling) return { error: `${business.name} doesn’t sell gift cards at the moment.` };
  if (!giftOffered(offer, order.amountMinor)) {
    const { min, max } = otherAmounts(offer);
    return { error: offer.other ? `Please enter an amount from ${formatMoney(min, business.currency)} to ${formatMoney(max, business.currency)}.` : "Please choose one of the amounts." };
  }
  const made = await db.transaction(async (tx) => {
    const unpaid = await tx.$count(giftCards, and(eq(giftCards.businessId, business.id), eq(giftCards.buyerEmail, order.buyerEmail), eq(giftCards.status, "ordered")));
    if (unpaid >= UNPAID_PER_EMAIL) return { error: "You have a few orders here that aren’t paid yet. The emails we sent you say how to pay for them." };
    const lately = await tx.$count(giftCards, and(eq(giftCards.visitor, order.visitor), gt(giftCards.createdAt, new Date(now.getTime() - 3_600_000))));
    if (lately >= ORDERS_PER_HOUR) return { error: "That’s a lot of orders in one hour. Please try again later." };
    return { card: await addCard(tx, { businessId: business.id, status: "ordered", currency: business.currency, months: offer.months, createdAt: now, ...order }) };
  });
  if ("error" in made) return { error: made.error! };
  const { card } = made;
  await record(card, "ordered", { type: "client" }, { amount_minor: card.amountMinor });
  later("order emails", async () => {
    await notify({
      businessId: business.id, kind: "gift_card.ordered", title: `${card.buyerName} ordered a gift card`,
      body: `${money(card, card.amountMinor)} · ${giftRef(card)} · waiting for payment`, href: "/app/gift-cards",
    });
    await Promise.all([sendOrderEmail(business, card), sendOwnerOrderEmail(business, card)]);
  });
  return { card };
}

/** The buyer says they've paid. The business checks its account. */
export async function sayPaid(token: string, reference: string | null, now = new Date()): Promise<{ error?: string }> {
  const data = await giftCardByToken(token);
  if (!data) return { error: "This order wasn’t found." };
  const [card] = await db
    .update(giftCards)
    .set({ saidPaidAt: now, paidReference: reference })
    .where(and(eq(giftCards.id, data.card.id), eq(giftCards.status, "ordered"), isNull(giftCards.saidPaidAt)))
    .returning();
  if (!card) return {};
  await record(card, "paid_said", { type: "client" });
  later("payment note", async () => {
    await notify({
      businessId: card.businessId, kind: "gift_card.paid", title: `${card.buyerName} says they’ve paid for a gift card`,
      body: [money(card, card.amountMinor), giftRef(card), reference].filter(Boolean).join(" · "), href: "/app/gift-cards",
    });
    await sendOwnerPaidEmail(data.business, card);
  });
  return {};
}

/* ---------- What the owner does ---------- */

/** The money is there: the card starts to work and goes out by email. */
export async function confirmGiftPayment(business: Business, userId: string, id: string, now = new Date()): Promise<void> {
  const card = await db.transaction(async (tx) => {
    const [order] = await tx.select().from(giftCards).where(owned(business.id, id)).for("update");
    if (order?.status !== "ordered") return null;
    const endsOn = order.months ? monthsLater(dateKeyInZone(now, business.timezone), order.months) : null;
    const [row] = await tx.update(giftCards).set({ status: "active", balanceMinor: order.amountMinor, activatedAt: now, endsOn, visitor: null }).where(eq(giftCards.id, id)).returning();
    await tx.insert(giftCardEntries).values({ cardId: id, kind: "start", amountMinor: order.amountMinor });
    return row;
  });
  if (!card) return;
  await record(card, "activated", { type: "user", id: userId }, { amount_minor: card.amountMinor });
  later("sending the card", () => sendCard(business, card.id));
}

/** Nothing has come in: the buyer gets the payment details again. */
export async function giftPaymentMissing(business: Business, userId: string, id: string): Promise<void> {
  const [card] = await db.update(giftCards).set({ saidPaidAt: null }).where(and(owned(business.id, id), eq(giftCards.status, "ordered"), isNotNull(giftCards.saidPaidAt))).returning();
  if (!card) return;
  await record(card, "not_paid", { type: "user", id: userId });
  later("missing payment email", () => sendMissingEmail(business, card));
}

/** Ends an order that nobody paid for, and forgets who it was. Its number isn't used again. */
const closeOrder = { status: "void", buyerName: null, buyerEmail: null, recipientName: null, recipientEmail: null, message: null, paidReference: null, visitor: null } as const;

export async function removeGiftOrder(business: Business, userId: string, id: string): Promise<void> {
  const [card] = await db.update(giftCards).set(closeOrder).where(and(owned(business.id, id), eq(giftCards.status, "ordered"))).returning();
  if (card) await record(card, "order_removed", { type: "user", id: userId });
}

/** Emails to addresses the business types in: only from pages that have had real visitors, and not too many. */
async function mayEmail(business: Business, now: Date): Promise<string | null> {
  if (!(await canInviteGuests(db, business.id, now)))
    return "You can email cards once your page is a day old and its first online appointment has taken place. Until then, leave the email empty and copy the card’s link instead.";
  const sent = await db.$count(
    activityEvents,
    and(eq(activityEvents.businessId, business.id), eq(activityEvents.key, "gift_card.emailed"), gte(activityEvents.occurredAt, new Date(now.getTime() - DAY))),
  );
  return sent < SENT_BY_HAND_PER_DAY ? null : `You’ve emailed ${SENT_BY_HAND_PER_DAY} cards today. Please copy the card’s link instead, or go on tomorrow.`;
}

/** A card the business makes itself: sold over the counter, a thank-you, a prize. */
export async function makeGiftCard(
  business: Business,
  userId: string,
  values: Pick<GiftCard, "amountMinor" | "recipientName" | "recipientEmail" | "message" | "endsOn">,
  now = new Date(),
): Promise<{ card: GiftCard } | { error: string }> {
  if (values.recipientEmail) {
    const no = await mayEmail(business, now);
    if (no) return { error: no };
  }
  const card = await db.transaction(async (tx) => {
    const row = await addCard(tx, { businessId: business.id, status: "active", currency: business.currency, balanceMinor: values.amountMinor, activatedAt: now, ...values });
    await tx.insert(giftCardEntries).values({ cardId: row.id, kind: "start", amountMinor: row.amountMinor });
    return row;
  });
  await record(card, "made", { type: "user", id: userId }, { amount_minor: card.amountMinor });
  if (card.recipientEmail) {
    await record(card, "emailed", { type: "user", id: userId });
    later("sending the card", () => sendCard(business, card.id));
  }
  return { card };
}

/** Emails a card that works to this address, and keeps the address with it. */
export async function emailGiftCard(business: Business, userId: string, id: string, email: string, now = new Date()): Promise<Result> {
  const no = await mayEmail(business, now);
  if (no) return { error: no };
  const [card] = await db.update(giftCards).set({ recipientEmail: email, sentAt: now }).where(and(owned(business.id, id), eq(giftCards.status, "active"))).returning();
  if (!card) return { error: "This card can’t be used any more." };
  await record(card, "emailed", { type: "user", id: userId });
  try {
    await sendRecipientEmail(business, card);
  } catch (err) {
    console.error("[gift-cards] sending by hand failed", id, err);
    return { error: "We couldn’t send the email. Please check the address and try again." };
  }
  return { ok: `Sent to ${email}.` };
}

/** Money put on or taken off by hand, for example when part of it was spent in the shop. */
export async function changeGiftBalance(business: Business, userId: string, id: string, typed: string, off: boolean, note: string | null): Promise<Result> {
  const done = await db.transaction(async (tx) => {
    const [card] = await tx.select().from(giftCards).where(owned(business.id, id)).for("update");
    if (card?.status !== "active") return { error: "This card can’t be used any more." };
    const amount = readGiftAmount(typed, card.currency);
    if (!amount) return { error: "Please enter an amount, like 20." };
    const amountMinor = off ? -amount : amount;
    const balanceMinor = card.balanceMinor + amountMinor;
    if (balanceMinor < 0) return { error: `There’s only ${money(card, card.balanceMinor)} on this card.` };
    if (balanceMinor > MAX_MONEY) return { error: "That’s too much for one card." };
    const [row] = await tx.update(giftCards).set({ balanceMinor }).where(eq(giftCards.id, id)).returning();
    await tx.insert(giftCardEntries).values({ cardId: id, kind: "changed", amountMinor, note });
    return { row, amountMinor };
  });
  if ("error" in done) return { error: done.error! };
  await record(done.row, "changed", { type: "user", id: userId }, { amount_minor: done.amountMinor });
  return { ok: `Saved. There’s ${money(done.row, done.row.balanceMinor)} on the card now.` };
}

export async function setGiftEnd(business: Business, userId: string, id: string, endsOn: string | null): Promise<Result> {
  const [card] = await db.update(giftCards).set({ endsOn }).where(and(owned(business.id, id), eq(giftCards.status, "active"))).returning();
  if (!card) return { error: "This card can’t be used any more." };
  await record(card, "end_changed", { type: "user", id: userId }, { ends_on: endsOn });
  return { ok: endsOn ? `It can be used until ${formatDay(endsOn)}.` : "It has no end date now." };
}

export async function voidGiftCard(business: Business, userId: string, id: string): Promise<void> {
  const [card] = await db.update(giftCards).set({ status: "void" }).where(and(owned(business.id, id), eq(giftCards.status, "active"))).returning();
  if (card) await record(card, "voided", { type: "user", id: userId }, { left_minor: card.balanceMinor });
}

/* ---------- On one booking, by the owner ---------- */

/** Locks the booking and hands it over with its service. */
async function lockBooking(tx: Tx, business: Business, bookingId: string) {
  const [booking] = await tx.select().from(bookings).where(and(eq(bookings.id, bookingId), eq(bookings.businessId, business.id))).for("update");
  const service = booking && (await tx.query.services.findFirst({ where: eq(services.id, booking.serviceId) }));
  return service ? { booking, service, total: booking.packageRootId ? 0 : bookingTotal(booking, service) } : null;
}

/** The client shows a card at the desk or tells its code on the phone. */
export async function payByGiftCard(business: Business, userId: string, bookingId: string, typed: string): Promise<Result> {
  const done = await db.transaction(async (tx) => {
    const found = await lockBooking(tx, business, bookingId);
    if (!found || found.booking.status === "cancelled") return { error: "This booking is cancelled." };
    const { booking, total } = found;
    if (booking.amountPaidMinor >= total) return { error: "This booking is paid already." };
    const card = await cardToSpend(tx, business, cleanGiftCode(typed), { lock: true });
    if ("error" in card) return { error: card.error };
    const { used } = await payWithCard(tx, card, [{ booking, total }]);
    return { card, used, left: card.balanceMinor - used, open: total - booking.amountPaidMinor - used };
  });
  if ("error" in done) return { error: done.error! };
  const { card, used, left, open } = done;
  await record(card, "used", { type: "user", id: userId }, { amount_minor: used, booking: bookingId });
  return { ok: `${money(card, used)} paid by gift card.${open > 0 ? ` ${money(card, open)} is still to pay.` : ""}${left > 0 ? ` ${money(card, left)} is left on the card.` : ""}` };
}

/** Undoes gift cards on a booking: the money goes back on them. */
export async function takeGiftCardOff(business: Business, userId: string, bookingId: string): Promise<Booking | null> {
  const done = await db.transaction(async (tx) => {
    const found = await lockBooking(tx, business, bookingId);
    return found?.booking.giftMinor ? { before: found.booking, now: await giveBack(tx, found.booking, business, found.service) } : null;
  });
  if (!done) return null;
  await recordEventSafe({
    key: "gift_card.returned", category: "billing", businessId: business.id, actor: { type: "user", id: userId }, target: { type: "booking", id: bookingId },
    channel: "web", result: "ok", metadata: { amount_minor: done.before.giftMinor, currency: business.currency },
  });
  return done.now;
}

/* ---------- Reading ---------- */

export type GiftCardData = { card: GiftCard; business: Business };

/** The card behind a private link, /g/<token>. */
export async function giftCardByToken(token: string): Promise<GiftCardData | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const card = await db.query.giftCards.findFirst({ where: eq(giftCards.token, token) });
  const business = card && (await db.query.businesses.findFirst({ where: eq(businesses.id, card.businessId) }));
  return business && !business.suspendedAt ? { card, business: effectiveBusiness(business) } : null;
}

export type GiftCardLine = { id: string; kind: string; amountMinor: number; note: string | null; at: Date; booking: { code: number; client: string; service: string } | null };

/** The owner's page: orders to check, cards (newest first, or those that match a search) and what's still to be used. */
export async function giftCardsFor(business: Business, search = "", now = new Date()) {
  const mine = eq(giftCards.businessId, business.id);
  const today = dateKeyInZone(now, business.timezone);
  const words = search.trim().slice(0, 80);
  const like = `%${words.replace(/[%_\\]/g, "\\$&")}%`;
  const number = /^(?:GIFT-)?(\d{1,9})$/i.exec(words)?.[1];
  const code = cleanGiftCode(words);
  const [orders, cards, open] = await Promise.all([
    db.select().from(giftCards).where(and(mine, eq(giftCards.status, "ordered"))).orderBy(sql`${giftCards.saidPaidAt} asc nulls last`, desc(giftCards.createdAt)).limit(100),
    db
      .select()
      .from(giftCards)
      .where(
        and(
          mine,
          isNotNull(giftCards.activatedAt),
          words
            ? or(
                code ? eq(giftCards.code, code) : ilike(giftCards.code, like),
                number ? eq(giftCards.number, Number(number)) : undefined,
                ilike(giftCards.buyerName, like), ilike(giftCards.buyerEmail, like), ilike(giftCards.recipientName, like), ilike(giftCards.recipientEmail, like),
              )
            : undefined,
        ),
      )
      .orderBy(desc(giftCards.activatedAt))
      .limit(100),
    db
      .select({ currency: giftCards.currency, cards: count(), left: sql<number>`sum(${giftCards.balanceMinor})`.mapWith(Number) })
      .from(giftCards)
      .where(and(mine, eq(giftCards.status, "active"), gt(giftCards.balanceMinor, 0), or(isNull(giftCards.endsOn), gte(giftCards.endsOn, today))))
      .groupBy(giftCards.currency),
  ]);
  const lines = cards.length
    ? await db
        .select({
          id: giftCardEntries.id, cardId: giftCardEntries.cardId, kind: giftCardEntries.kind, amountMinor: giftCardEntries.amountMinor,
          note: giftCardEntries.note, at: giftCardEntries.createdAt, code: bookings.code, client: clients.name, service: services.name,
        })
        .from(giftCardEntries)
        .leftJoin(bookings, eq(bookings.id, giftCardEntries.bookingId))
        .leftJoin(clients, eq(clients.id, bookings.clientId))
        .leftJoin(services, eq(services.id, bookings.serviceId))
        .where(inArray(giftCardEntries.cardId, cards.map((c) => c.id)))
        .orderBy(asc(giftCardEntries.createdAt), asc(giftCardEntries.id))
    : [];
  const history = new Map<string, GiftCardLine[]>();
  for (const { cardId, code: booked, client, service, ...line } of lines) {
    history.set(cardId, [...(history.get(cardId) ?? []), { ...line, booking: booked !== null && client && service ? { code: booked, client, service } : null }]);
  }
  return { orders, cards: cards.map((card) => ({ card, state: giftState(card, today), history: history.get(card.id) ?? [] })), open, today };
}

/** Has this business ever had a card or an order? Its page stays open to it then, whatever its plan. */
export const hasGiftCards = async (businessId: string) =>
  !!(await db.query.giftCards.findFirst({ where: and(eq(giftCards.businessId, businessId), or(eq(giftCards.status, "ordered"), isNotNull(giftCards.activatedAt))), columns: { id: true } }));

/** For the owner's export. Codes and private links stay out of it, like the links to bookings. */
export async function giftCardRows(businessId: string) {
  const [cards, entries] = await Promise.all([
    db.select().from(giftCards).where(and(eq(giftCards.businessId, businessId), or(eq(giftCards.status, "ordered"), isNotNull(giftCards.activatedAt)))).orderBy(asc(giftCards.number)),
    db
      .select({ entry: giftCardEntries, booking: bookings.code })
      .from(giftCardEntries)
      .innerJoin(giftCards, eq(giftCards.id, giftCardEntries.cardId))
      .leftJoin(bookings, eq(bookings.id, giftCardEntries.bookingId))
      .where(eq(giftCards.businessId, businessId))
      .orderBy(asc(giftCardEntries.createdAt)),
  ]);
  return cards.map((c) => ({
    reference: giftRef(c), status: c.status, currency: c.currency, amountMinor: c.amountMinor, balanceMinor: c.balanceMinor, endsOn: c.endsOn,
    buyerName: c.buyerName, buyerEmail: c.buyerEmail, recipientName: c.recipientName, recipientEmail: c.recipientEmail, message: c.message,
    orderedAt: c.createdAt, startedAt: c.activatedAt,
    changes: entries.filter((e) => e.entry.cardId === c.id).map(({ entry, booking }) => ({ kind: entry.kind, amountMinor: entry.amountMinor, booking, note: entry.note, at: entry.createdAt })),
  }));
}

/* ---------- Emails ---------- */

const ownerOf = (business: Business) => db.query.users.findFirst({ where: eq(users.id, business.ownerId), columns: { email: true } });
const boughtFooter = (business: Business, t: T) => t("You’re getting this because you ordered a gift card from {name}.", { name: business.name });

async function sendOrderEmail(business: Business, card: GiftCard) {
  const t = emailWords(business, card.language);
  const listed = (await listMethods(business.id)).length > 0;
  const vars = { amount: t.money(card.amountMinor, card.currency), name: business.name };
  const rows: ShellRow[] = [[t("Gift card"), vars.amount]];
  if (card.recipientName) rows.push([t("For"), card.recipientName]);
  rows.push([t("Reference"), giftRef(card)]);
  const { html, text } = clientLayout(business, {
    t,
    badge: { label: t("Waiting for payment"), tone: "warn" },
    heading: t("Thanks for your order"),
    paragraphs: [`${t("The gift card is ready as soon as {name} has your payment of {amount}.", vars)}${listed ? "" : ` ${payWords(business, t)}`}`],
    rows,
    button: { label: listed ? t("How to pay {amount}", vars) : t("See your order"), url: pageOf(business, card) },
    note: t("Please add the reference to your payment, so that they know it’s from you."),
    footer: boughtFooter(business, t),
  });
  await sendMail({ businessId: business.id, toClient: true, to: card.buyerEmail!, replyTo: (await ownerOf(business))?.email, subject: t("Your gift card order: {amount} at {name}", vars), html, text });
}

async function sendMissingEmail(business: Business, card: GiftCard) {
  const t = emailWords(business, card.language);
  const { html, text } = clientLayout(business, {
    t,
    badge: { label: t("Payment not found"), tone: "warn" },
    heading: t("{name} couldn’t find your payment", { name: business.name }),
    paragraphs: [t("Please check that it went through. If it did, answer this email and tell them when and how you paid.")],
    rows: [[t("Gift card"), t.money(card.amountMinor, card.currency)], [t("Reference"), giftRef(card)]],
    button: { label: t("See how to pay"), url: pageOf(business, card) },
    footer: boughtFooter(business, t),
  });
  await sendMail({ businessId: business.id, toClient: true, to: card.buyerEmail!, replyTo: (await ownerOf(business))?.email, subject: t("Your payment for {reference} at {name}", { reference: giftRef(card), name: business.name }), html, text });
}

const orderRows = (card: GiftCard): [string, string][] => [
  ["Gift card", money(card, card.amountMinor)],
  ["Reference", giftRef(card)],
  ["Bought by", `${card.buyerName} · ${card.buyerEmail}`],
  ...(card.recipientName ? ([["For", card.recipientName]] as [string, string][]) : []),
];

async function sendOwnerOrderEmail(business: Business, card: GiftCard) {
  const owner = await ownerOf(business);
  if (!owner) return;
  const { html, text } = ownerLayout({
    badge: { label: "Waiting for payment", tone: "warn" },
    heading: `${card.buyerName} ordered a gift card`,
    paragraphs: ["Press “Payment received” once the money is in your account. The card works from then on, and we email it."],
    rows: orderRows(card),
    button: { label: "Open gift cards", url: siteUrl("/app/gift-cards") },
    note: "They pay you directly. CalBuz doesn’t see or hold the money.",
  });
  await sendMail({ businessId: business.id, to: owner.email, replyTo: card.buyerEmail!, subject: `Gift card ordered: ${money(card, card.amountMinor)} by ${card.buyerName}`, html, text });
}

async function sendOwnerPaidEmail(business: Business, card: GiftCard) {
  const owner = await ownerOf(business);
  if (!owner) return;
  const rows = orderRows(card);
  if (card.paidReference) rows.splice(2, 0, ["Their note", card.paidReference]);
  const { html, text } = ownerLayout({
    badge: { label: "Payment to check", tone: "warn" },
    heading: `${card.buyerName} says they’ve paid ${money(card, card.amountMinor)}`,
    paragraphs: ["Check that the money is in your account, then press “Payment received”. The card works from then on, and we email it."],
    rows,
    button: { label: "Check and confirm", url: siteUrl("/app/gift-cards") },
  });
  await sendMail({ businessId: business.id, to: owner.email, replyTo: card.buyerEmail!, subject: `Payment to check: gift card ${giftRef(card)}, ${money(card, card.amountMinor)}`, html, text });
}

async function sendRecipientEmail(business: Business, card: GiftCard) {
  const t = emailWords(business, card.language);
  const vars = { amount: t.money(card.balanceMinor, card.currency), name: business.name, buyer: card.buyerName ?? "", recipient: card.recipientName ?? "" };
  const rows: ShellRow[] = [[t("Gift card"), vars.amount], [t("Code"), card.code]];
  if (card.endsOn) rows.push([t("Use it by"), t.day(card.endsOn)]);
  const { html, text } = clientLayout(business, {
    t,
    badge: { label: t("Gift card"), tone: "good" },
    heading: card.recipientName
      ? card.buyerName ? t("{recipient}, here is a gift for you from {buyer}", vars) : t("{recipient}, here is a gift for you", vars)
      : card.buyerName ? t("Here is a gift for you from {buyer}", vars) : t("Here is a gift for you"),
    paragraphs: [
      ...(card.message ? [`“${card.message}”`] : []),
      t("You have {amount} to spend at {name}. Enter the code when you book online, or show it when you visit.", vars),
    ],
    rows,
    button: { label: t("See your gift card"), url: pageOf(business, card) },
    note: [business.giftCards?.note, t("Keep the code to yourself: whoever has it can use the card.")].filter(Boolean).join(" "),
    footer: card.buyerName ? t("You’re getting this because {buyer} gave you a gift card for {name}.", vars) : t("You’re getting this because {name} made you a gift card.", vars),
  });
  const subject = card.buyerName ? t("A gift card for you from {buyer}: {amount} at {name}", vars) : t("A gift card for you: {amount} at {name}", vars);
  await sendMail({ businessId: business.id, toClient: true, to: card.recipientEmail!, replyTo: (await ownerOf(business))?.email, subject, html, text });
}

async function sendReadyEmail(business: Business, card: GiftCard, sent: boolean) {
  const t = emailWords(business, card.language);
  const vars = { amount: t.money(card.amountMinor, card.currency), name: business.name, email: card.recipientEmail ?? "" };
  const rows: ShellRow[] = [[t("Gift card"), vars.amount]];
  if (card.recipientName) rows.push([t("For"), card.recipientName]);
  if (card.endsOn) rows.push([t("Use it by"), t.day(card.endsOn)]);
  const { html, text } = clientLayout(business, {
    t,
    badge: { label: t("Payment received"), tone: "good" },
    heading: t("Your gift card is ready"),
    paragraphs: [
      sent
        ? t("Thank you! {name} has your payment, and we’ve emailed the card to {email}.", vars)
        : t("Thank you! {name} has your payment. Open the card to print it, or send its link to whoever it’s for.", vars),
    ],
    rows,
    button: { label: t("See the gift card"), url: pageOf(business, card) },
    footer: boughtFooter(business, t),
  });
  await sendMail({ businessId: business.id, toClient: true, to: card.buyerEmail!, replyTo: (await ownerOf(business))?.email, subject: t("Your gift card is ready: {amount} at {name}", vars), html, text });
}

/** Sends a card that has started to work: to whoever it's for, and a note to its buyer. Once; a failed try is taken back. */
async function sendCard(business: Business, id: string): Promise<boolean> {
  const [card] = await db.update(giftCards).set({ sentAt: new Date() }).where(and(eq(giftCards.id, id), eq(giftCards.status, "active"), isNull(giftCards.sentAt))).returning();
  if (!card) return false;
  // A new page can't email people it doesn't know. Its buyers get the link to pass on.
  const direct = !!card.recipientEmail && (!card.buyerEmail || (await canInviteGuests(db, business.id)));
  try {
    if (direct) await sendRecipientEmail(business, card);
    else if (card.buyerEmail) await sendReadyEmail(business, card, false);
  } catch (err) {
    await db.update(giftCards).set({ sentAt: null }).where(eq(giftCards.id, id));
    throw err;
  }
  if (direct && card.buyerEmail) {
    try {
      await sendReadyEmail(business, card, true);
    } catch (err) {
      console.error("[gift-cards] note to the buyer failed", id, err);
    }
  }
  return true;
}

/** Requests the business never answered, whose time is over: what a gift card paid goes back on it. */
async function returnUnanswered(now: Date): Promise<number> {
  const waiting = await db
    .select({ id: bookings.id, business: businesses })
    .from(bookings)
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .where(and(gt(bookings.giftMinor, 0), eq(bookings.status, "pending_approval"), lt(bookings.endAt, now)))
    .limit(100);
  let returned = 0;
  for (const { id, business } of waiting) {
    try {
      const since = new Date();
      const done = await db.transaction(async (tx) => {
        const found = await lockBooking(tx, business, id);
        if (found?.booking.status !== "pending_approval" || !found.booking.giftMinor) return null;
        return giveBack(tx, found.booking, business, found.service);
      });
      if (!done) continue;
      returned++;
      await recordEventSafe({
        key: "gift_card.returned", category: "billing", businessId: business.id, actor: { type: "worker" }, target: { type: "booking", id },
        channel: "job", result: "ok", metadata: { reason: "unanswered", currency: business.currency },
      });
      if (!business.suspendedAt) await sendGiftReturnedEmail(id, since);
    } catch (err) {
      console.error("[gift-cards] returning failed", id, err);
    }
  }
  return returned;
}

/** Once a day: old orders nobody paid for end, unanswered requests give money back, and cards whose email failed are sent again. */
export async function runGiftCards(now = new Date()) {
  const returned = await returnUnanswered(now);
  const ended = await db
    .update(giftCards)
    .set(closeOrder)
    .where(and(eq(giftCards.status, "ordered"), isNull(giftCards.saidPaidAt), lt(giftCards.createdAt, new Date(now.getTime() - ORDER_DAYS * DAY))))
    .returning({ id: giftCards.id });
  await db.update(giftCards).set({ visitor: null }).where(and(isNotNull(giftCards.visitor), lt(giftCards.createdAt, new Date(now.getTime() - DAY))));
  const unsent = await db
    .select({ id: giftCards.id, business: businesses })
    .from(giftCards)
    .innerJoin(businesses, eq(businesses.id, giftCards.businessId))
    .where(
      and(
        eq(giftCards.status, "active"), isNull(giftCards.sentAt), isNull(businesses.suspendedAt), or(isNotNull(giftCards.recipientEmail), isNotNull(giftCards.buyerEmail)),
        gt(giftCards.activatedAt, new Date(now.getTime() - 7 * DAY)), lt(giftCards.activatedAt, new Date(now.getTime() - 120_000)),
      ),
    )
    .limit(100);
  let sent = 0;
  let failed = 0;
  for (const { id, business } of unsent) {
    try {
      if (await sendCard(effectiveBusiness(business), id)) sent++;
    } catch (err) {
      failed++;
      console.error("[gift-cards] sending again failed", id, err);
    }
  }
  return { ended: ended.length, returned, sent, failed };
}
