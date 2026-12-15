import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { urlValidation, verifyZoomSignature } from "./zoom-events";

const secret = "s".repeat(22);
const sign = (body: string, ts: string) => "v0=" + createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex");

describe("Zoom app events", () => {
  const now = 1_800_000_000_000;
  const ts = String(now / 1000);
  const body = '{"event":"app_deauthorized","payload":{"user_id":"u1"}}';

  it("accepts Zoom's signature and refuses changed, old or missing ones", () => {
    expect(verifyZoomSignature(body, ts, sign(body, ts), secret, now)).toBe(true);
    expect(verifyZoomSignature(body + " ", ts, sign(body, ts), secret, now)).toBe(false);
    expect(verifyZoomSignature(body, ts, sign(body, ts), secret, now + 10 * 60_000)).toBe(false);
    expect(verifyZoomSignature(body, null, sign(body, ts), secret, now)).toBe(false);
    expect(verifyZoomSignature(body, ts, "v0=nope", secret, now)).toBe(false);
  });

  it("answers the URL check with the token hashed by the secret", () => {
    expect(urlValidation("abc", secret)).toEqual({ plainToken: "abc", encryptedToken: createHmac("sha256", secret).update("abc").digest("hex") });
  });
});
