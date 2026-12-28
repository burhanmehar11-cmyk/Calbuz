/**
 * Carries a gift card's code from the card's page to the booking form, in this tab only. A code is money, so it never
 * goes into an address, which ends up in histories, logs and the tags on a booking page. Browsers can refuse this
 * storage; then people type the code.
 */
const key = (slug: string) => `gift:${slug}`;

export function rememberGift(slug: string, code: string) {
  try {
    window.sessionStorage.setItem(key(slug), code);
  } catch {}
}

export function rememberedGift(slug: string): string | null {
  try {
    return window.sessionStorage.getItem(key(slug));
  } catch {
    return null;
  }
}

export function forgetGift(slug: string) {
  try {
    window.sessionStorage.removeItem(key(slug));
  } catch {}
}
