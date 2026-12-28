/** Redirect after booking and conversion tracking (Pro). Pure helpers, shared by settings and public pages. */

/**
 * Google tag IDs: Analytics 4 (G-…) or Google Ads (AW-…), the latter optionally
 * with a conversion label (AW-123456789/AbC-dEf) to count bookings as Ads conversions.
 */
export const GA_ID_RE = /^(G-[A-Z0-9]{4,16}|AW-\d{6,14}(\/[A-Za-z0-9_-]{4,40})?)$/;

export function normalizeGaId(raw: string): string | null | "invalid" {
  const value = raw.trim();
  if (!value) return null;
  const [tag, ...label] = value.split("/");
  const id = [tag.toUpperCase(), ...label].join("/");
  return GA_ID_RE.test(id) ? id : "invalid";
}

/** The tag to load and configure, and the Ads conversion to send a booking to, if any. */
export function googleTag(id: string): { tag: string; sendTo: string | null } {
  const [tag, label] = id.split("/");
  return { tag, sendTo: label ? id : null };
}

/**
 * Set on a form that the page's scripts send: they open the next page themselves. A form sent before they have
 * loaded comes without it, and its action redirects instead.
 */
export const SCRIPTED = "scripted";

/** A booking as the business's own tags hear about it: never who booked, or the link to it. */
export type Conversion = {
  /** The booking code. */
  id: string;
  value: number;
  currency: string;
  service: string;
  /** The Google Ads conversion to count it as, if the business set one. */
  sendTo: string | null;
};

/**
 * An address without the name and email a link can carry to fill in the booking form, or null when it has
 * neither. Any other value with an email address in it goes too.
 */
export function withoutDetails(address: string): string | null {
  const url = new URL(address);
  const personal = [...url.searchParams].filter(([key, value]) => key === "name" || key === "email" || /\S@\S/.test(value));
  if (!personal.length) return null;
  for (const [key] of personal) url.searchParams.delete(key);
  return url.toString();
}

/** An https URL on a public host, or null for blank, or "invalid". */
export function normalizeRedirectUrl(raw: string): string | null | "invalid" {
  const value = raw.trim();
  if (!value) return null;
  if (value.length > 500) return "invalid";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "invalid";
  }
  if (url.protocol !== "https:" || url.username || url.password) return "invalid";
  const host = url.hostname.toLowerCase();
  if (!host.includes(".") || host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) {
    return "invalid";
  }
  return url.toString();
}

export type RedirectDetails = {
  code: string;
  startAt: Date;
  endAt: Date;
  service: string;
  status: string;
  clientName?: string | null;
  clientEmail?: string | null;
};

/** Where to send the client, with the booking's details added when asked. */
export function redirectTarget(base: string, withDetails: boolean, d: RedirectDetails): string {
  const url = new URL(base);
  if (withDetails) {
    url.searchParams.set("booking_code", d.code);
    url.searchParams.set("start", d.startAt.toISOString());
    url.searchParams.set("end", d.endAt.toISOString());
    url.searchParams.set("service", d.service);
    url.searchParams.set("status", d.status);
    if (d.clientName) url.searchParams.set("name", d.clientName);
    if (d.clientEmail) url.searchParams.set("email", d.clientEmail);
  }
  return url.toString();
}

/** A Meta Pixel ID: 10 to 20 digits. Empty turns it off. */
export function normalizePixelId(raw: string): string | null | "invalid" {
  const value = raw.replace(/\s/g, "");
  if (!value) return null;
  return /^\d{10,20}$/.test(value) ? value : "invalid";
}
