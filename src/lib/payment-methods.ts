/**
 * The business's own ways to get paid: links and accounts the client pays
 * directly. CalBuz shows them on the booking page and never holds the money.
 * Shared by the owner form (validation) and the client page (pay links).
 */
import { formatPhone, normalizePhone } from "./phone";
import { currencyDigits, PAYPAL_CURRENCIES } from "./money";

export const METHOD_KINDS = [
  "paypal_me",
  "stripe_link",
  "jazzcash",
  "easypaisa",
  "sadapay",
  "nayapay",
  "raast",
  "bank",
  "link",
] as const;
export type MethodKind = (typeof METHOD_KINDS)[number];

export const MAX_METHODS = 8;

interface KindInfo {
  name: string;
  /** What the owner types. */
  valueLabel: string;
  placeholder: string;
  /** Offered first to businesses in these countries; empty = everywhere. */
  countries: string[];
  /** The owner types a label (bank name or button text). */
  needsLabel?: { label: string; placeholder: string };
  /** The name on the account is required (wallets, bank, Raast). */
  needsAccountName?: boolean;
}

export const KIND_INFO: Record<MethodKind, KindInfo> = {
  paypal_me: { name: "PayPal.me", valueLabel: "PayPal.me link or name", placeholder: "paypal.me/yourname", countries: [] },
  stripe_link: {
    name: "Stripe Payment Link",
    valueLabel: "Payment Link",
    placeholder: "https://buy.stripe.com/…",
    countries: [],
  },
  jazzcash: { name: "JazzCash", valueLabel: "JazzCash number", placeholder: "0300 1234567", countries: ["PK"], needsAccountName: true },
  easypaisa: { name: "Easypaisa", valueLabel: "Easypaisa number", placeholder: "0345 1234567", countries: ["PK"], needsAccountName: true },
  sadapay: { name: "SadaPay", valueLabel: "SadaPay number", placeholder: "0300 1234567", countries: ["PK"], needsAccountName: true },
  nayapay: { name: "NayaPay", valueLabel: "NayaPay ID or number", placeholder: "yourname@nayapay or 0300 1234567", countries: ["PK"], needsAccountName: true },
  raast: { name: "Raast", valueLabel: "Raast ID (mobile number or IBAN)", placeholder: "0300 1234567", countries: ["PK"], needsAccountName: true },
  bank: {
    name: "Bank transfer",
    valueLabel: "IBAN or account number",
    placeholder: "PK36 SCBL 0000 0011 2345 6702",
    countries: [],
    needsLabel: { label: "Bank name", placeholder: "e.g. Meezan Bank" },
    needsAccountName: true,
  },
  link: {
    name: "Other payment link",
    valueLabel: "Link (https://…)",
    placeholder: "https://…",
    countries: [],
    needsLabel: { label: "Button text", placeholder: "e.g. Pay with Wise" },
  },
};

/** Kinds in the order the owner sees them: local wallets first, then the rest. */
export function kindsFor(country: string): MethodKind[] {
  const local = METHOD_KINDS.filter((k) => KIND_INFO[k].countries.includes(country));
  const global = METHOD_KINDS.filter((k) => !KIND_INFO[k].countries.length);
  return [...local, ...global];
}

export function isMethodKind(k: string): k is MethodKind {
  return (METHOD_KINDS as readonly string[]).includes(k);
}

export interface MethodInput {
  kind: string;
  label?: string;
  value: string;
  accountName?: string;
}

export type CleanMethod = { kind: MethodKind; label: string; value: string; accountName: string | null };

const WALLETS = new Set<MethodKind>(["jazzcash", "easypaisa", "sadapay", "raast"]);

function httpsUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" && u.hostname.includes(".") && !u.username && !u.password ? u : null;
  } catch {
    return null;
  }
}

/** Checks what the owner typed and returns it in stored form, or an error to show. */
export function cleanMethod(input: MethodInput): CleanMethod | { error: string } {
  if (!isMethodKind(input.kind)) return { error: "Choose how clients pay." };
  const kind = input.kind;
  const info = KIND_INFO[kind];
  const raw = input.value.trim();
  const accountName = (input.accountName ?? "").trim().slice(0, 80) || null;
  let label = (input.label ?? "").trim().slice(0, 40);
  if (!raw) return { error: `Enter the ${info.valueLabel.toLowerCase()}.` };
  if (raw.length > 200) return { error: "That’s too long." };
  if (info.needsAccountName && !accountName) return { error: "Enter the name on the account, so clients know they’re paying you." };
  if (info.needsLabel && !label) return { error: `Enter the ${info.needsLabel.label.toLowerCase()}.` };
  if (!info.needsLabel) label = info.name;

  let value = raw;
  switch (kind) {
    case "paypal_me": {
      const m = raw.match(/^(?:https?:\/\/)?(?:www\.)?(?:paypal\.me|paypal\.com\/paypalme)\/([A-Za-z0-9._-]{1,40})\/?$/i) ?? raw.match(/^@?([A-Za-z0-9._-]{1,40})$/);
      if (!m) return { error: "Enter your PayPal.me link, like paypal.me/yourname." };
      value = m[1];
      break;
    }
    case "stripe_link": {
      const u = httpsUrl(raw);
      if (!u || u.hostname !== "buy.stripe.com" || u.pathname.length < 2) return { error: "Enter a Stripe Payment Link that starts with https://buy.stripe.com/." };
      value = `${u.origin}${u.pathname}`;
      break;
    }
    case "jazzcash":
    case "easypaisa":
    case "sadapay": {
      const phone = normalizePhone(raw, "PK");
      if (!phone || !phone.startsWith("+923")) return { error: "Enter a Pakistani mobile number, like 0300 1234567." };
      value = phone;
      break;
    }
    case "nayapay": {
      const phone = normalizePhone(raw, "PK");
      if (phone && phone.startsWith("+923")) value = phone;
      else if (/^[a-z0-9._-]{2,40}@nayapay$/i.test(raw)) value = raw.toLowerCase();
      else return { error: "Enter a NayaPay ID (name@nayapay) or mobile number." };
      break;
    }
    case "raast": {
      const phone = normalizePhone(raw, "PK");
      const iban = raw.replace(/\s+/g, "").toUpperCase();
      if (phone && phone.startsWith("+923")) value = phone;
      else if (/^PK\d{2}[A-Z]{4}\d{16}$/.test(iban)) value = iban;
      else return { error: "Enter a Raast ID: your mobile number or IBAN." };
      break;
    }
    case "bank": {
      const compact = raw.replace(/[\s-]+/g, "").toUpperCase();
      if (/^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$/.test(compact)) value = compact.replace(/(.{4})/g, "$1 ").trim();
      else if (/^[0-9A-Za-z -]{4,40}$/.test(raw)) value = raw;
      else return { error: "Enter an IBAN or account number." };
      break;
    }
    case "link": {
      const u = httpsUrl(raw);
      if (!u) return { error: "Enter a link that starts with https://." };
      value = u.toString();
      break;
    }
  }
  return { kind, label, value, accountName };
}

/** The number or ID as clients read it. */
export function displayValue(kind: MethodKind, value: string): string {
  if (kind === "paypal_me") return `paypal.me/${value}`;
  if (value.startsWith("+") && (WALLETS.has(kind) || kind === "nayapay")) {
    // Local style for Pakistani numbers: 0300 1234567.
    return value.startsWith("+92") ? `0${value.slice(3, 6)} ${value.slice(6)}` : formatPhone(value);
  }
  if (kind === "stripe_link" || kind === "link") return value.replace(/^https:\/\//, "").replace(/\/$/, "");
  return value;
}

/** What the copy button copies: digits for wallets, the IBAN without spaces. */
export function copyValue(kind: MethodKind, value: string): string | null {
  if (kind === "paypal_me" || kind === "stripe_link" || kind === "link") return null;
  if (value.startsWith("+92")) return `0${value.slice(3)}`;
  if (kind === "bank" || kind === "raast") return value.replace(/\s+/g, "");
  return value;
}

/** Amount in major units for links ("25", "19.5"). */
function majorString(minor: number, currency: string): string {
  return String(minor / 10 ** currencyDigits(currency.toUpperCase()));
}

/**
 * Where the Pay button goes, or null for accounts the client pays in their
 * own app (wallets, bank). PayPal.me gets the amount when PayPal takes the
 * currency; a Stripe Payment Link gets the booking's code, or the gift card's
 * number, as its reference.
 */
export function payUrl(
  kind: MethodKind,
  value: string,
  opts: { amountMinor: number; currency: string; reference: string; email?: string | null },
): string | null {
  switch (kind) {
    case "paypal_me": {
      const cur = opts.currency.toUpperCase();
      const amount = opts.amountMinor > 0 && PAYPAL_CURRENCIES.has(cur) ? `/${majorString(opts.amountMinor, cur)}${cur}` : "";
      return `https://paypal.me/${encodeURIComponent(value)}${amount}`;
    }
    case "stripe_link": {
      const u = new URL(value);
      u.searchParams.set("client_reference_id", `calbuz-${opts.reference}`);
      if (opts.email) u.searchParams.set("prefilled_email", opts.email);
      return u.toString();
    }
    case "link":
      return value;
    default:
      return null;
  }
}

/* ---------- Payment screenshots ---------- */

export const MAX_PROOF_BYTES = 2 * 1024 * 1024;

/** The image type from its first bytes (not the name or the browser's claim), or null. */
export function sniffImage(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) return "image/png";
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  )
    return "image/webp";
  return null;
}
