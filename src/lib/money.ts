/**
 * Money is stored in the currency's minor units (paisa, cents; yen has none).
 * PKR keeps the local "Rs 2,500" style; other currencies use the
 * standard symbol ("$19", "£25", "AED 150").
 */

// ISO 4217 minor units. Intl's display digits differ (it shows PKR with 0),
// so storage follows ISO, which is also what card processors expect.
const ZERO_DECIMAL = new Set([
  "BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "PYG", "RWF", "UGX", "UYI", "VND", "VUV", "XAF", "XOF", "XPF",
]);
const THREE_DECIMAL = new Set(["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]);

/** The most that a price, or a booking with everything in it, can come to: the database holds whole numbers up to 2^31. */
export const MAX_MONEY = 2_000_000_000;

export function currencyDigits(currency: string): number {
  if (ZERO_DECIMAL.has(currency)) return 0;
  if (THREE_DECIMAL.has(currency)) return 3;
  return 2;
}

/** `exact` keeps the cents of whole amounts, for columns of figures: "£50.00". */
export function formatMoney(minor: number, currency = "PKR", exact = false): string {
  const digits = currencyDigits(currency);
  const major = minor / 10 ** digits;
  const least = exact ? digits : Number.isInteger(major) ? 0 : Math.min(digits, 2);
  if (currency === "PKR") {
    return `Rs ${major.toLocaleString("en-US", { minimumFractionDigits: least, maximumFractionDigits: 2 })}`;
  }
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: least,
    maximumFractionDigits: digits,
  }).format(major);
}

/** The symbol shown next to price inputs ("Rs", "$", "€", "AED"). */
export function currencySymbol(currency: string): string {
  if (currency === "PKR") return "Rs";
  const part = new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "narrowSymbol" })
    .formatToParts(0)
    .find((p) => p.type === "currency");
  return part?.value ?? currency;
}

/** Parses "2,500" or "2500.50" (major units) into minor units. Returns null if invalid. */
export function parseMoneyToMinor(value: string, currency = "PKR"): number | null {
  const cleaned = value.replace(/[^\d.]/g, "");
  if (!cleaned) return 0;
  const digits = currencyDigits(currency);
  const pattern = digits === 0 ? /^\d+$/ : new RegExp(`^\\d+(\\.\\d{1,${digits}})?$`);
  if (!pattern.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 10 ** digits);
}

/** Minor units back to the typed form ("2500", "19.5"). */
export function minorToInput(minor: number, currency = "PKR"): string {
  if (!minor) return "";
  return String(minor / 10 ** currencyDigits(currency));
}

/* ---------- Amounts for payment providers ---------- */

// Stripe charges these in whole units; ISK and UGX are zero-decimal but
// Stripe still wants them with two (always "00") decimals.
const STRIPE_ZERO_DECIMAL = new Set([
  "BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "VND", "VUV", "XAF", "XOF", "XPF",
]);

/** A stored amount in the unit Stripe expects (`unit_amount`). */
export function stripeAmount(minor: number, currency: string): number {
  const c = currency.toUpperCase();
  const major = minor / 10 ** currencyDigits(c);
  if (STRIPE_ZERO_DECIMAL.has(c)) return Math.round(major);
  if (THREE_DECIMAL.has(c)) return Math.round(major * 100) * 10; // three decimals, last one 0
  return Math.round(major * 100);
}

/** Currencies PayPal can take payments in. */
export const PAYPAL_CURRENCIES = new Set([
  "AUD", "BRL", "CAD", "CNY", "CZK", "DKK", "EUR", "HKD", "HUF", "ILS", "JPY", "MYR", "MXN", "TWD", "NZD",
  "NOK", "PHP", "PLN", "GBP", "SGD", "SEK", "CHF", "THB", "USD",
]);
const PAYPAL_NO_DECIMALS = new Set(["HUF", "JPY", "TWD"]);

/** A stored amount as PayPal's `value` string ("25.00", or "2500" for yen). */
export function paypalValue(minor: number, currency: string): string {
  const c = currency.toUpperCase();
  const major = minor / 10 ** currencyDigits(c);
  return PAYPAL_NO_DECIMALS.has(c) ? String(Math.round(major)) : major.toFixed(2);
}
