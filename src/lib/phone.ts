import { getExampleNumber, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";
import mobileExamples from "libphonenumber-js/mobile/examples";

/**
 * Phone helpers. Numbers are stored in E.164 (+923001234567, +14155550123).
 * Local formats are read using the business's country, so a Lahore salon
 * can type 0300 1234567 and a London clinic 07700 900123.
 */

export const DEFAULT_COUNTRY: CountryCode = "PK";

/**
 * Returns E.164, or null if it isn't a valid number. Landlines are refused
 * because confirmations go to WhatsApp or SMS, unless the number is only for reference.
 */
export function normalizePhone(input: string, defaultCountry: string = DEFAULT_COUNTRY, opts: { landline?: boolean } = {}): string | null {
  const value = input?.trim();
  if (!value) return null;
  const withPlus = value.startsWith("00") ? `+${value.slice(2)}` : value;
  const parsed = parsePhoneNumberFromString(withPlus, defaultCountry as CountryCode);
  if (!parsed || !parsed.isValid()) return null;
  if (!opts.landline && parsed.getType() === "FIXED_LINE") return null;
  return parsed.number;
}

/** Digits only, as wa.me expects ("923001234567"). */
export function waDigits(e164: string): string {
  return e164.replace(/\D/g, "");
}

/** "+92 300 1234567" for display. */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}

/** A local-format mobile number for placeholders and error hints ("0301 2345678"). */
export function examplePhone(country: string = DEFAULT_COUNTRY): string {
  try {
    return getExampleNumber(country as CountryCode, mobileExamples)?.formatNational() ?? "";
  } catch {
    return "";
  }
}
