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

export function currencyDigits(currency: string): number {
  if (ZERO_DECIMAL.has(currency)) return 0;
  if (THREE_DECIMAL.has(currency)) return 3;
  return 2;
}

export function formatMoney(minor: number, currency = "PKR"): string {
  const digits = currencyDigits(currency);
  const major = minor / 10 ** digits;
  const whole = Number.isInteger(major);
  if (currency === "PKR") {
    return `Rs ${major.toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
  }
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: whole ? 0 : Math.min(digits, 2),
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
