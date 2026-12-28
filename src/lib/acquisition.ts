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

/** The part of an address that stays the same for one connection: IPv6 devices can change the second half at will. */
export function ipNetwork(ip: string) {
  if (isIP(ip) !== 6 || ip.startsWith("::ffff:")) return ip;
  const [left, right] = ip.split("::").map((half) => (half ? half.split(":") : []));
  const groups = right ? [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right] : left;
  return groups.slice(0, 4).join(":");
}
