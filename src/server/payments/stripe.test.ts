import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { verifyStripeSignature } = await import("./stripe");

const secret = "whsec_test";
const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
const sign = (t: number, raw = body, key = secret) => createHmac("sha256", key).update(`${t}.${raw}`).digest("hex");

describe("Stripe webhook signature", () => {
  const now = 1_800_000_000_000;
  const t = Math.floor(now / 1000);
  it("accepts a fresh, correct signature", () => {
    expect(verifyStripeSignature(body, `t=${t},v1=${sign(t)}`, secret, now)).toBe(true);
  });
  it("accepts when one of several v1 signatures matches (secret rolling)", () => {
    expect(verifyStripeSignature(body, `t=${t},v1=${sign(t, body, "old")},v1=${sign(t)}`, secret, now)).toBe(true);
  });
  it("refuses a changed body, a wrong secret, an old timestamp or no header", () => {
    expect(verifyStripeSignature(body + " ", `t=${t},v1=${sign(t)}`, secret, now)).toBe(false);
    expect(verifyStripeSignature(body, `t=${t},v1=${sign(t, body, "other")}`, secret, now)).toBe(false);
    expect(verifyStripeSignature(body, `t=${t - 600},v1=${sign(t - 600)}`, secret, now)).toBe(false);
    expect(verifyStripeSignature(body, null, secret, now)).toBe(false);
    expect(verifyStripeSignature(body, `t=${t},v1=${sign(t)}`, "", now)).toBe(false);
  });
});
