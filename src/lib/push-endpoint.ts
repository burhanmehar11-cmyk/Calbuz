/**
 * The notification services browsers use: Google (Chrome, Samsung Internet, Opera), Mozilla, Apple, Microsoft.
 * Our server posts to the address a browser hands us, so it only ever accepts one of theirs.
 */
const SERVICES = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/;

export function isPushEndpoint(value: string): boolean {
  if (value.length > 1000) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.protocol === "https:" && !url.port && !url.username && !url.password && SERVICES.test(url.hostname);
}
