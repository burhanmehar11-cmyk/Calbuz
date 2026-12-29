import type { BookedTax, Booking, Business, Service, TaxSettings } from "@/db/schema";
import { en, type T } from "./i18n";

/**
 * The tax on a business's prices (VAT, GST, sales tax). Its prices have the tax in them, or it's added when someone
 * books. A booking keeps the tax it was made with, so a change of the setting never changes what a client agreed to pay.
 */

export const MAX_TAXES = 3;
export const MAX_TAX_NAME = 20;
/** Rates are whole numbers, in thousandths of a percent: 20% is 20000. */
const WHOLE = 100_000;

/** A rate as typed ("20", "8.875 %", "8,875"); null when it isn't one. */
export function readRate(raw: unknown): number | null {
  const typed = String(raw ?? "").replace(/[\s%]/g, "").replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,3})?$/.test(typed)) return null;
  const rate = Math.round(Number(typed) * 1000);
  return rate > 0 && rate <= WHOLE ? rate : null;
}

export const rateInput = (rate: number) => String(rate / 1000);
export const rateLabel = (rate: number) => `${rateInput(rate)}%`;
/** "VAT 20%". */
export const taxLabel = (l: { name: string; rate: number }) => `${l.name} ${rateLabel(l.rate)}`;
/** "GST + QST". */
export const taxNames = (tax: Pick<TaxSettings, "lines">) => tax.lines.map((l) => l.name).join(" + ");

/** The tax on this service today. Null: the business has none. No lines: this service has none. */
export const taxFor = (business: Pick<Business, "tax">, service: Pick<Service, "taxFree">): TaxSettings | null =>
  business.tax && (service.taxFree ? { ...business.tax, lines: [] } : business.tax);

/** What a price comes to with the tax, and how much of that is tax. */
export function withTax(price: number, tax: TaxSettings | null): { total: number; taxMinor: number; tax: BookedTax | null } {
  if (!tax) return { total: price, taxMinor: 0, tax: null };
  const { included } = tax;
  const net = included ? Math.round((price * WHOLE) / (WHOLE + tax.lines.reduce((sum, l) => sum + l.rate, 0))) : price;
  let left = price - net;
  const lines = tax.lines.map((l, i) => {
    let minor = Math.round((net * l.rate) / WHOLE);
    if (included) {
      // The parts make up exactly what's in the price: the last takes what rounding left.
      if (i === tax.lines.length - 1 || minor > left) minor = left;
      left -= minor;
    }
    return { name: l.name, rate: l.rate, minor };
  });
  const taxMinor = lines.reduce((sum, l) => sum + l.minor, 0);
  return { total: net + taxMinor, taxMinor, tax: { included, lines } };
}

/**
 * The tax in a booking that costs `total`. One made before the business had set its tax up gets today's, as a part of
 * the price they agreed on.
 */
export function bookingTax(b: Pick<Booking, "tax">, total: number, business: Pick<Business, "tax">, service: Pick<Service, "taxFree">): BookedTax | null {
  if (b.tax) return b.tax;
  const today = taxFor(business, service);
  return today && withTax(total, { ...today, included: true }).tax;
}

/** Did tax come on top of the price? Then the client has to see what it comes to. */
export const taxOnTop = (tax: BookedTax | null): boolean => !!tax && !tax.included && tax.lines.some((l) => l.minor > 0);

/* ---------- In words ---------- */

/** What follows a price when tax comes on top of it: " + VAT". */
export const taxSuffix = (tax: TaxSettings | null) => (tax && !tax.included && tax.lines.length ? ` + ${taxNames(tax)}` : "");

/** A service's price in a list: "£50", "£50 + VAT", "Free". */
export const priceLabel = (minor: number, currency: string, tax: TaxSettings | null, t: T = en) => (minor > 0 ? `${t.money(minor, currency)}${taxSuffix(tax)}` : t("Free"));

/** "£8.33 VAT (20%)", for `times` of them; "" when there's no tax. */
export const taxText = (tax: BookedTax | null, currency: string, times = 1, t: T = en) =>
  (tax?.lines ?? []).filter((l) => l.minor > 0).map((l) => `${t.money(l.minor * times, currency)} ${l.name} (${rateLabel(l.rate)})`).join(t(" and "));

/* ---------- The owner's form ---------- */

/** What the tax is called where most businesses with one have it. Only a suggestion: rates are for the owner to fill in. */
export const suggestTaxName = (country: string) =>
  ["AU", "CA", "IN", "MY", "NZ", "PK", "SG"].includes(country) ? "GST" : country === "US" ? "Sales tax" : "VAT";

/** Fields: `mode` (none, included or added), and `taxName` and `taxRate`, several times. */
export function readTax(fd: FormData): { tax: TaxSettings | null } | { error: string } {
  const mode = fd.get("mode");
  if (mode === "none") return { tax: null };
  if (mode !== "included" && mode !== "added") return { error: "Please choose whether your prices include tax." };
  const names = fd.getAll("taxName").map((v) => String(v).replace(/\s+/g, " ").trim());
  const rates = fd.getAll("taxRate").map((v) => String(v).trim());
  const lines: TaxSettings["lines"] = [];
  for (let i = 0; i < Math.min(MAX_TAXES, Math.max(names.length, rates.length)); i++) {
    const [name, typed] = [names[i] ?? "", rates[i] ?? ""];
    if (!typed && (!name || i > 0)) continue;
    const rate = readRate(typed);
    if (!rate) return { error: typed ? `“${typed}” isn’t a rate. Enter a number, like 20 or 8.875.` : `Enter the rate of ${name}, like 20.` };
    if (!name) return { error: "Enter what the tax is called, like VAT." };
    if (name.length > MAX_TAX_NAME) return { error: `Please keep the name of the tax under ${MAX_TAX_NAME} letters.` };
    if (lines.some((l) => l.name.toLowerCase() === name.toLowerCase())) return { error: `“${name}” is there twice. Give each tax its own name.` };
    lines.push({ name, rate });
  }
  return lines.length ? { tax: { included: mode === "included", lines } } : { error: "Enter the name and the rate of your tax." };
}
