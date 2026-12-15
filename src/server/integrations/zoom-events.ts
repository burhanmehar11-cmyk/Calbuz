import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Zoom app events (Marketplace → your app → Features → Event subscriptions).
 * Zoom signs each request with the app's Secret Token:
 *   x-zm-signature = "v0=" + HMAC-SHA256(secret, "v0:" + x-zm-request-timestamp + ":" + body)
 * and checks the URL once with an endpoint.url_validation event.
 */
export const zoomSecretToken = () => process.env.ZOOM_WEBHOOK_SECRET_TOKEN?.trim() || null;

const FIVE_MINUTES = 5 * 60;

export function verifyZoomSignature(raw: string, timestamp: string | null, signature: string | null, secret: string, now = Date.now()): boolean {
  if (!timestamp || !signature || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > FIVE_MINUTES) return false;
  const expected = "v0=" + createHmac("sha256", secret).update(`v0:${timestamp}:${raw}`).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The answer Zoom expects when it validates the endpoint URL. */
export function urlValidation(plainToken: string, secret: string) {
  return { plainToken, encryptedToken: createHmac("sha256", secret).update(plainToken).digest("hex") };
}
