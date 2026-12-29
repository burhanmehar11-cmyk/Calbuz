import type { BillTo, BookedTax, Booking, Invoice, InvoiceLine, InvoiceSettings, Service } from "@/db/schema";
import { extrasPrice } from "./extras";
import { en, msg, type T } from "./i18n";
import { cleanWords } from "./reviews";
import { parseDateKey } from "./time";

/**
 * Invoices for bookings (Pro). What's on one is saved when it's made and doesn't change: to correct it, the business
 * cancels it and makes a new one with the next number. Whether it's paid comes from its booking.
 */

export const FIRST_NUMBER = "INV-1001";
export const PAY_DAYS = [0, 7, 14, 30, 60];
export const MAX_BILL_NAME = 100;
export const MAX_DETAILS = 400;
export const MAX_TAX_NUMBER = 40;
export const MAX_INVOICE_NOTE = 400;
const MAX_LABEL = 30;
/** How long after it was made a client can still have their details put on an invoice that has none. */
export const REDO_DAYS = 30;

/* ---------- Numbers ---------- */

/** An invoice number as typed, or null when it can't be counted up from: it has to end in digits. */
export function cleanLabel(raw: unknown): string | null {
  const label = String(raw ?? "").replace(/\s+/g, " ").trim();
  return label.length <= MAX_LABEL && /^[\p{L}\d][\p{L}\d ._/#-]*$/u.test(label) && /\d$/.test(label) ? label : null;
}

function split(label: string): { head: string; digits: string } {
  const [, head, digits] = /^(.*?)(\d{1,9})$/.exec(label)!;
  return { head, digits };
}

/** "INV-0099" → "INV-0100". */
export function labelAfter(label: string): string {
  const { head, digits } = split(label);
  return head + String(Number(digits) + 1).padStart(digits.length, "0");
}

/** The highest number already used that counting on from `next` would reach; null when the way is free. */
export function usedAhead(next: string, used: string[]): string | null {
  const from = split(next);
  let top: string | null = null;
  for (const label of used) {
    const { head, digits } = split(label);
    if (head.toLowerCase() !== from.head.toLowerCase() || Number(digits) < Number(from.digits)) continue;
    if (!top || Number(digits) > Number(split(top).digits)) top = label;
  }
  return top;
}

/* ---------- Which bookings ---------- */

/** Can this booking have an invoice? Not a request, nor what's off, imported or free. A package has one for all its sessions. */
export const invoiceable = (b: Pick<Booking, "status" | "source" | "packageRootId">, total: number) =>
  b.status === "confirmed" && b.source !== "imported" && !b.packageRootId && total > 0;

/** Can the client take it themselves now? Once they've paid, or after the visit. */
export const clientMayInvoice = (
  s: Pick<InvoiceSettings, "clients"> | null,
  b: Pick<Booking, "status" | "source" | "packageRootId" | "paymentStatus" | "endAt" | "attendance">,
  total: number,
  now: Date,
) => !!s?.clients && invoiceable(b, total) && (b.paymentStatus === "paid" || (b.endAt <= now && b.attendance !== "no_show"));

/** Can the client still have their details put on this one? It's cancelled then, and a new one made. */
export const clientMayRedo = (s: Pick<InvoiceSettings, "clients"> | null, i: Pick<Invoice, "buyer" | "createdAt" | "voidedAt">, now: Date) =>
  !!s?.clients && !i.voidedAt && !i.buyer.details && now.getTime() - i.createdAt.getTime() < REDO_DAYS * 86_400_000;

/* ---------- What's on it ---------- */

export function invoiceLines(
  b: Pick<Booking, "extras" | "discountedTotal" | "packageSize" | "startAt" | "endAt">,
  service: Pick<Service, "name" | "durationMinutes">,
  total: number,
  tax: BookedTax | null,
  /** The day of the visit where the business is. */
  day: string,
  timezone: string,
  t: T = en,
): InvoiceLine[] {
  const extras = b.extras ?? [];
  const onTop = tax && !tax.included ? tax.lines.reduce((sum, l) => sum + l.minor, 0) : 0;
  const minutes = Math.round((b.endAt.getTime() - b.startAt.getTime()) / 60_000);
  const what = b.packageSize
    ? t("{n} sessions of {length}", { n: b.packageSize, length: t.duration(service.durationMinutes) })
    : [`${t.day(day)}${t.comma}${t.time(b.startAt, timezone)}`, minutes > 0 ? t.duration(minutes) : null].filter(Boolean).join(" · ");
  return [
    { text: service.name, note: b.discountedTotal === null ? what : `${what} · ${t("price after discount")}`, quantity: 1, amountMinor: Math.max(0, total - onTop - extrasPrice(extras)) },
    ...extras.map((x) => ({ text: x.name, note: null, quantity: x.quantity, amountMinor: x.priceMinor * x.quantity })),
  ];
}

/* ---------- How it stands ---------- */

type Paid = Pick<Booking, "paymentStatus" | "amountPaidMinor" | "status">;
export type InvoiceState = "void" | "paid" | "off" | "overdue" | "part" | "open";

export const paidOf = (i: Pick<Invoice, "totalMinor">, b: Paid | null) =>
  !b ? 0 : b.paymentStatus === "paid" ? i.totalMinor : Math.min(i.totalMinor, b.amountPaidMinor);

/** `off`: not paid, and its booking was cancelled since. `today` in the business's time zone. */
export function invoiceState(i: Pick<Invoice, "totalMinor" | "dueOn" | "voidedAt">, b: Paid | null, today: string): InvoiceState {
  if (i.voidedAt) return "void";
  const paid = paidOf(i, b);
  if (paid >= i.totalMinor) return "paid";
  if (b?.status === "cancelled") return "off";
  if (i.dueOn && i.dueOn < today) return "overdue";
  return paid > 0 ? "part" : "open";
}

export const invoiceTitle = (i: Pick<Invoice, "seller" | "taxMinor">) => (i.seller.taxTitle && i.taxMinor > 0 ? msg("Tax invoice") : msg("Invoice"));

/* ---------- Periods, for the list and the export ---------- */

export const PERIODS = [
  { id: "", label: "All time" },
  { id: "month", label: "This month" },
  { id: "last-month", label: "Last month" },
  { id: "quarter", label: "This quarter" },
  { id: "last-quarter", label: "Last quarter" },
  { id: "year", label: "This year" },
  { id: "last-year", label: "Last year" },
] as const;

/** The first and last day of a period; null for all time. */
export function periodDays(id: string, today: string): { from: string; to: string } | null {
  const { y, m } = parseDateKey(today);
  const quarter = Math.floor((m - 1) / 3) * 3;
  // Its first month, counted from this January, and how many there are.
  const span = new Map<string, [number, number]>([
    ["month", [m - 1, 1]], ["last-month", [m - 2, 1]], ["quarter", [quarter, 3]], ["last-quarter", [quarter - 3, 3]], ["year", [0, 12]], ["last-year", [-12, 12]],
  ]).get(id);
  if (!span) return null;
  const day = (month: number, date: number) => new Date(Date.UTC(y, month, date)).toISOString().slice(0, 10);
  return { from: day(span[0], 1), to: day(span[0] + span[1], 0) };
}

/* ---------- What people type ---------- */

export function cleanBillTo(raw: { name: unknown; details: unknown }): BillTo | { error: string } {
  const name = String(raw.name ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_BILL_NAME).trim();
  return name ? { name, details: cleanWords(raw.details, MAX_DETAILS) } : { error: "Enter the name of the person or company the invoice is for." };
}

export type InvoiceForm = { settings: Omit<InvoiceSettings, "autoSince">; auto: boolean; next: string };

/** The owner's form. */
export function readInvoiceSettings(fd: FormData): InvoiceForm | { error: string } {
  const name = String(fd.get("name") ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_BILL_NAME).trim();
  if (!name) return { error: "Enter the name of your business, as it should be on the invoice." };
  const next = cleanLabel(fd.get("next"));
  if (!next) return { error: "The number of your next invoice has to end in digits, like INV-1001." };
  const days = String(fd.get("days") ?? "");
  return {
    settings: {
      name,
      details: cleanWords(fd.get("details"), MAX_DETAILS),
      taxNumber: String(fd.get("taxNumber") ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TAX_NUMBER).trim() || null,
      taxTitle: fd.get("taxTitle") === "on",
      days: days && PAY_DAYS.includes(Number(days)) ? Number(days) : null,
      note: cleanWords(fd.get("note"), MAX_INVOICE_NOTE) || null,
      clients: fd.get("clients") === "on",
    },
    auto: fd.get("auto") === "on",
    next,
  };
}
