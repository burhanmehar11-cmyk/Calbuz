import type { Booking, Business, GiftCard, GiftCardSettings } from "@/db/schema";
import { currencyDigits, MAX_MONEY, parseMoneyToMinor } from "./money";
import { cleanWords } from "./reviews";
import { parseDateKey } from "./time";
import { en, type T } from "./i18n";

/**
 * Gift cards (Pro): money a business is paid ahead, spent with a code. The part of a booking that a card pays counts
 * as paid: `amountPaidMinor` includes it and `giftMinor` says how much it was. So deposits, reminders, online
 * payments and what's left to pay work as they do for any other money.
 */

export const MAX_GIFT_AMOUNTS = 6;
export const GIFT_MONTHS = [6, 12, 24, 36, 60];
export const MAX_GIFT_NAME = 60;
export const MAX_GIFT_MESSAGE = 300;
export const MAX_GIFT_NOTE = 300;
/** An order nobody paid for goes after this long. */
export const ORDER_DAYS = 30;

/** No 0, O, 1, I or L: people read these out and copy them by hand. 12 of them make a code too long to guess. */
export const GIFT_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE = new RegExp(`^[${GIFT_LETTERS}]{12}$`);

/** "abcd efgh-jkmn", as typed → "ABCD-EFGH-JKMN", or null when it can't be a code. */
export function cleanGiftCode(raw: unknown): string | null {
  const letters = String(raw ?? "").slice(0, 60).toUpperCase().replace(/[^A-Z0-9]/g, "");
  return CODE.test(letters) ? letters.match(/.{4}/g)!.join("-") : null;
}

/** What people call a card: the payment's reference, and never the code. */
export const giftRef = (c: Pick<GiftCard, "number">) => `GIFT-${c.number}`;

export type GiftState = "ordered" | "active" | "used" | "over" | "void";
/** `today` in the business's time zone. */
export function giftState(c: Pick<GiftCard, "status" | "balanceMinor" | "endsOn">, today: string): GiftState {
  if (c.status !== "active") return c.status;
  if (c.balanceMinor <= 0) return "used";
  return c.endsOn && c.endsOn < today ? "over" : "active";
}

/** The same day of the month, some months on. The 31st becomes the last day of a shorter month. */
export function monthsLater(day: string, months: number): string {
  const { y, m, d } = parseDateKey(day);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0));
  return `${last.toISOString().slice(0, 8)}${String(Math.min(d, last.getUTCDate())).padStart(2, "0")}`;
}

export const monthsLabel = (months: number, t: T = en) => (months % 12 ? t.n(months, "{n} month", "{n} months") : t.n(months / 12, "{n} year", "{n} years"));

/* ---------- On a booking ---------- */

type Money = Pick<Booking, "paymentStatus" | "amountDueMinor" | "amountPaidMinor" | "giftMinor">;
type NewMoney = Omit<Money, "amountDueMinor">;

/** What a card can pay of a booking that costs `total`. */
export const giftPart = (balance: number, total: number, paid = 0) => Math.max(0, Math.min(balance, total - paid));

/** What a card pays of these visits, one after the other; what's left to pay; and how much of that is deposits. */
export function giftSplit(balance: number, price: number, deposit = 0, visits = 1) {
  let left = balance;
  let due = 0;
  for (let i = 0; i < visits; i++) {
    const part = giftPart(left, price);
    left -= part;
    due += Math.max(0, deposit - part);
  }
  const credit = balance - left;
  return { credit, toPay: price * visits - credit, due };
}

/** A booking's money once a card has paid `part` of it. Bookings on Free have no payment status, and keep it that way. */
export function withGift(b: Money, total: number, part: number): NewMoney {
  const paid = b.amountPaidMinor + part;
  const paymentStatus =
    b.paymentStatus === "none" ? "none"
    : paid >= total ? "paid"
    : b.paymentStatus === "due" && paid >= b.amountDueMinor ? "deposit_paid"
    : b.paymentStatus;
  return { paymentStatus, amountPaidMinor: paid, giftMinor: b.giftMinor + part };
}

/** The same booking when the cards get their money back. `atVisit`: clients of this booking may pay when they come. */
export function withoutGift(b: Money, total: number, atVisit: boolean): NewMoney {
  const paid = Math.max(0, b.amountPaidMinor - b.giftMinor);
  const deposit = b.amountDueMinor < total;
  const paymentStatus =
    b.paymentStatus === "none" ? "none"
    : paid >= total ? "paid"
    : deposit ? (paid >= b.amountDueMinor ? "deposit_paid" : "due")
    : atVisit ? "pay_at_visit"
    : "due";
  return { paymentStatus, amountPaidMinor: paid, giftMinor: 0 };
}

/* ---------- What people type ---------- */

/** An amount as typed, in minor units; null when it isn't one. */
export function readGiftAmount(raw: unknown, currency: string): number | null {
  const minor = parseMoneyToMinor(String(raw ?? "").slice(0, 20), currency);
  return minor && minor > 0 && minor <= MAX_MONEY ? minor : null;
}

/** What "another amount" may be. */
export const otherAmounts = (s: Pick<GiftCardSettings, "amounts">) => ({ min: s.amounts[0], max: Math.min(MAX_MONEY, s.amounts.at(-1)! * 10) });

/** May someone order a card for this much? */
export function giftOffered(s: Pick<GiftCardSettings, "amounts" | "other">, amount: number): boolean {
  const { min, max } = otherAmounts(s);
  return s.amounts.includes(amount) || (s.other && amount >= min && amount <= max);
}

/** Mail apps turn "example.com" into a link. A card goes to people who never asked for it, so its words may not hold one. */
export const hasWebAddress = (text: string) =>
  /https?:|www\.|[\p{L}\d-]\.(?:com|net|org|info|biz|io|co|ly|gl|app|link|site|online|shop|store|xyz|top|club|live|click|icu|ru|cn)(?![\p{L}\d])/iu.test(text);

export const cleanGiftName = (raw: unknown) => String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_GIFT_NAME).trim();
export const cleanGiftMessage = (raw: unknown) => cleanWords(raw, MAX_GIFT_MESSAGE);

/** The owner's form: fields `amount` (several), `other`, `months` and `note`. */
export function readGiftSettings(fd: FormData, currency: string): Omit<GiftCardSettings, "selling"> | { error: string } {
  const typed = fd.getAll("amount").map((v) => String(v).trim()).filter(Boolean).slice(0, MAX_GIFT_AMOUNTS);
  const amounts = typed.map((v) => readGiftAmount(v, currency));
  if (amounts.includes(null)) return { error: `“${typed[amounts.indexOf(null)]}” isn’t an amount. Enter a number, like 50.` };
  if (!amounts.length) return { error: "Enter at least one amount." };
  const months = Number(fd.get("months"));
  return {
    amounts: [...new Set(amounts as number[])].sort((a, b) => a - b),
    other: fd.get("other") === "on",
    months: GIFT_MONTHS.includes(months) ? months : null,
    note: cleanWords(fd.get("note"), MAX_GIFT_NOTE) || null,
  };
}

/** Three round amounts to start with, from what the services cost: 50, 100 and 200 when most cost about 35. */
export function suggestAmounts(prices: number[], currency: string): number[] {
  const paid = prices.filter((p) => p > 0).sort((a, b) => a - b);
  if (!paid.length) return [];
  const middle = paid[Math.floor((paid.length - 1) / 2)];
  const round: number[] = [];
  for (let unit = 10 ** currencyDigits(currency); unit <= MAX_MONEY; unit *= 10) round.push(unit, unit * 2, unit * 5);
  const from = round.findIndex((r) => r >= middle);
  return round.slice(from, from + 3).filter((r) => r <= MAX_MONEY);
}

/** How the buyer gets the money to the business, when its page has no list of ways to pay. */
export const payWords = (business: Pick<Business, "name" | "paymentInstructions">, t: T = en) =>
  business.paymentInstructions ?? t("{name} will send you the payment details.", { name: business.name });
