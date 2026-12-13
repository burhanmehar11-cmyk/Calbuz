import { isIP } from "node:net";

export const SOURCE_COOKIE = "calbuz_source";
export function sourceLabel(value?: string | null) {
  const label = value?.trim().toLowerCase();
  return label && /^[a-z0-9][a-z0-9 _.-]{0,79}$/.test(label) && !isIP(label) ? label : null;
}

export function entrySource(url: URL, referrer: string | null) {
  const tag = sourceLabel(url.searchParams.get("utm_source")) || sourceLabel(url.searchParams.get("ref"));
  if (tag) return tag;
  if (!referrer) return null;
  try {
    const ref = new URL(referrer);
    if (
      !["https:", "http:"].includes(ref.protocol) ||
      ref.hostname === url.hostname ||
      /(^|\.)calbuz\.com$/.test(ref.hostname)
    )
      return null;
    return sourceLabel(ref.hostname.replace(/^www\./, ""));
  } catch {
    return null;
  }
}

// Only trust Vercel's own proxy header in production. Ignore arbitrary client-supplied forwarding chains.
export function signInIp(headers: Pick<Headers, "get">, vercel: boolean, localTest: boolean) {
  const raw = (
    vercel ? headers.get("x-vercel-forwarded-for") : localTest ? headers.get("x-forwarded-for") : null
  )?.trim();
  if (!raw || !isIP(raw) || raw.includes("%")) return null;
  if (isIP(raw) === 4) return raw;
  return new URL("https://[" + raw + "]").hostname.slice(1, -1);
}
