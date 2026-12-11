import { getCountries, getCountryCallingCode, type CountryCode } from "libphonenumber-js";

/**
 * Country defaults for a new business: currency, main time zone, how clients
 * are usually reached, and local presets. Countries not listed get USD,
 * their own name and calling code, and the owner picks the time zone.
 */

export type ContactMode = "whatsapp" | "email" | "both";

interface CountryDefaults {
  currency: string;
  timezone: string;
  /** Where clients live on WhatsApp, ask for a number first. */
  contact: ContactMode;
  /** Friday prayer break on by default. */
  fridayBreak?: boolean;
  language?: "en" | "ur" | "roman_ur" | "ar" | "es" | "fr";
}

const DEFAULTS: Partial<Record<CountryCode, CountryDefaults>> = {
  // South Asia
  PK: { currency: "PKR", timezone: "Asia/Karachi", contact: "whatsapp", fridayBreak: true },
  IN: { currency: "INR", timezone: "Asia/Kolkata", contact: "whatsapp" },
  BD: { currency: "BDT", timezone: "Asia/Dhaka", contact: "whatsapp", fridayBreak: true },
  LK: { currency: "LKR", timezone: "Asia/Colombo", contact: "whatsapp" },
  NP: { currency: "NPR", timezone: "Asia/Kathmandu", contact: "whatsapp" },
  // Gulf and Middle East
  AE: { currency: "AED", timezone: "Asia/Dubai", contact: "whatsapp", fridayBreak: true },
  SA: { currency: "SAR", timezone: "Asia/Riyadh", contact: "whatsapp", fridayBreak: true, language: "ar" },
  QA: { currency: "QAR", timezone: "Asia/Qatar", contact: "whatsapp", fridayBreak: true },
  KW: { currency: "KWD", timezone: "Asia/Kuwait", contact: "whatsapp", fridayBreak: true },
  BH: { currency: "BHD", timezone: "Asia/Bahrain", contact: "whatsapp", fridayBreak: true },
  OM: { currency: "OMR", timezone: "Asia/Muscat", contact: "whatsapp", fridayBreak: true },
  EG: { currency: "EGP", timezone: "Africa/Cairo", contact: "whatsapp", fridayBreak: true, language: "ar" },
  JO: { currency: "JOD", timezone: "Asia/Amman", contact: "whatsapp", fridayBreak: true, language: "ar" },
  TR: { currency: "TRY", timezone: "Europe/Istanbul", contact: "whatsapp" },
  // Southeast and East Asia, Oceania
  MY: { currency: "MYR", timezone: "Asia/Kuala_Lumpur", contact: "whatsapp", fridayBreak: true },
  ID: { currency: "IDR", timezone: "Asia/Jakarta", contact: "whatsapp" },
  SG: { currency: "SGD", timezone: "Asia/Singapore", contact: "whatsapp" },
  PH: { currency: "PHP", timezone: "Asia/Manila", contact: "both" },
  TH: { currency: "THB", timezone: "Asia/Bangkok", contact: "both" },
  VN: { currency: "VND", timezone: "Asia/Ho_Chi_Minh", contact: "both" },
  JP: { currency: "JPY", timezone: "Asia/Tokyo", contact: "email" },
  KR: { currency: "KRW", timezone: "Asia/Seoul", contact: "email" },
  CN: { currency: "CNY", timezone: "Asia/Shanghai", contact: "email" },
  HK: { currency: "HKD", timezone: "Asia/Hong_Kong", contact: "both" },
  AU: { currency: "AUD", timezone: "Australia/Sydney", contact: "email" },
  NZ: { currency: "NZD", timezone: "Pacific/Auckland", contact: "email" },
  // Africa
  NG: { currency: "NGN", timezone: "Africa/Lagos", contact: "whatsapp" },
  KE: { currency: "KES", timezone: "Africa/Nairobi", contact: "whatsapp" },
  ZA: { currency: "ZAR", timezone: "Africa/Johannesburg", contact: "whatsapp" },
  GH: { currency: "GHS", timezone: "Africa/Accra", contact: "whatsapp" },
  MA: { currency: "MAD", timezone: "Africa/Casablanca", contact: "whatsapp", language: "fr" },
  // Europe
  GB: { currency: "GBP", timezone: "Europe/London", contact: "email" },
  IE: { currency: "EUR", timezone: "Europe/Dublin", contact: "email" },
  DE: { currency: "EUR", timezone: "Europe/Berlin", contact: "email" },
  FR: { currency: "EUR", timezone: "Europe/Paris", contact: "email", language: "fr" },
  ES: { currency: "EUR", timezone: "Europe/Madrid", contact: "both", language: "es" },
  IT: { currency: "EUR", timezone: "Europe/Rome", contact: "both" },
  NL: { currency: "EUR", timezone: "Europe/Amsterdam", contact: "email" },
  BE: { currency: "EUR", timezone: "Europe/Brussels", contact: "email", language: "fr" },
  PT: { currency: "EUR", timezone: "Europe/Lisbon", contact: "both" },
  CH: { currency: "CHF", timezone: "Europe/Zurich", contact: "email" },
  SE: { currency: "SEK", timezone: "Europe/Stockholm", contact: "email" },
  NO: { currency: "NOK", timezone: "Europe/Oslo", contact: "email" },
  DK: { currency: "DKK", timezone: "Europe/Copenhagen", contact: "email" },
  PL: { currency: "PLN", timezone: "Europe/Warsaw", contact: "email" },
  // Americas
  US: { currency: "USD", timezone: "America/New_York", contact: "email" },
  CA: { currency: "CAD", timezone: "America/Toronto", contact: "email" },
  MX: { currency: "MXN", timezone: "America/Mexico_City", contact: "whatsapp", language: "es" },
  BR: { currency: "BRL", timezone: "America/Sao_Paulo", contact: "whatsapp" },
  AR: { currency: "ARS", timezone: "America/Argentina/Buenos_Aires", contact: "whatsapp", language: "es" },
  CO: { currency: "COP", timezone: "America/Bogota", contact: "whatsapp", language: "es" },
  CL: { currency: "CLP", timezone: "America/Santiago", contact: "whatsapp", language: "es" },
  PE: { currency: "PEN", timezone: "America/Lima", contact: "whatsapp", language: "es" },
};

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export interface Country {
  code: CountryCode;
  name: string;
  callingCode: string;
  currency: string;
  timezone: string | null;
  contact: ContactMode;
  fridayBreak: boolean;
  language: "en" | "ur" | "roman_ur" | "ar" | "es" | "fr";
}

export function countryInfo(code: string): Country | null {
  if (!isCountryCode(code)) return null;
  const d = DEFAULTS[code];
  return {
    code,
    name: regionNames.of(code) ?? code,
    callingCode: getCountryCallingCode(code),
    currency: d?.currency ?? "USD",
    timezone: d?.timezone ?? null,
    contact: d?.contact ?? "email",
    fridayBreak: d?.fridayBreak ?? false,
    language: d?.language ?? "en",
  };
}

export function isCountryCode(code: string): code is CountryCode {
  return (getCountries() as string[]).includes(code);
}

/** Every country, sorted by name, for pickers. */
export function allCountries(): { code: CountryCode; name: string }[] {
  return getCountries()
    .map((code) => ({ code, name: regionNames.of(code) ?? code }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** All IANA time zones the runtime knows. */
export function allTimeZones(): string[] {
  return Intl.supportedValuesOf("timeZone");
}

export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** All ISO currencies the runtime knows. */
export function allCurrencies(): string[] {
  return Intl.supportedValuesOf("currency");
}

export function isCurrency(code: string): boolean {
  return allCurrencies().includes(code);
}

/** "Pakistan time", "Gulf time" style labels are fuzzy; show the zone's own name. */
export function timeZoneLabel(tz: string, at = new Date()): string {
  const name =
    new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "long" })
      .formatToParts(at)
      .find((p) => p.type === "timeZoneName")?.value ?? tz;
  return `${name} (${tz.replace(/_/g, " ")})`;
}

export interface CountryOption {
  code: string;
  name: string;
  currency: string;
  timezone: string | null;
  contact: ContactMode;
}

/** Compact list for client-side pickers. */
export function countryOptions(): CountryOption[] {
  return allCountries().map(({ code }) => {
    const c = countryInfo(code)!;
    return { code, name: c.name, currency: c.currency, timezone: c.timezone, contact: c.contact };
  });
}

/** Best guess at the visitor's country from a browser time zone and language ("en-GB"). */
export function guessCountry(timeZone: string | undefined, locale: string | undefined): string | null {
  if (timeZone) {
    for (const [code, d] of Object.entries(DEFAULTS)) if (d?.timezone === timeZone) return code;
  }
  const region = locale?.split("-")[1]?.toUpperCase();
  if (region && isCountryCode(region)) return region;
  return null;
}
