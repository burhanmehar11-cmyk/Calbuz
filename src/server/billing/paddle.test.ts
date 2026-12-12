import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { choosePrices, planFromProductName, signPaddleBody, verifyPaddleSignature } = await import("./paddle");

describe("verifyPaddleSignature", () => {
  const secret = "pdl_ntfset_test";
  const body = '{"event_id":"evt_1"}';
  it("accepts Paddle's ts;h1 signature over ts:body", () => {
    expect(verifyPaddleSignature(body, signPaddleBody(body, secret), secret)).toBe(true);
  });
  it("refuses a wrong secret, a changed body, an old timestamp and junk", () => {
    expect(verifyPaddleSignature(body, signPaddleBody(body, "other"), secret)).toBe(false);
    expect(verifyPaddleSignature(`${body} `, signPaddleBody(body, secret), secret)).toBe(false);
    const old = Math.floor(Date.now() / 1000) - 600;
    expect(verifyPaddleSignature(body, signPaddleBody(body, secret, old), secret)).toBe(false);
    expect(verifyPaddleSignature(body, "ts=abc;h1=zz", secret)).toBe(false);
    expect(verifyPaddleSignature(body, null, secret)).toBe(false);
    expect(verifyPaddleSignature(body, signPaddleBody(body, secret), "")).toBe(false);
  });
  it("accepts any of several h1 values (secret rotation)", () => {
    const good = signPaddleBody(body, secret);
    const ts = good.split(";")[0];
    expect(verifyPaddleSignature(body, `${ts};h1=${"0".repeat(64)};${good.split(";")[1]}`, secret)).toBe(true);
  });
});

describe("plan prices", () => {
  const price = (id: string, name: string, interval: string, amount = "800", status = "active") => ({
    id,
    status,
    billing_cycle: { interval, frequency: 1 },
    unit_price: { amount, currency_code: "USD" },
    product: { name },
  });
  it("matches products named Pro and Team by billing cycle", () => {
    expect(planFromProductName("CalBuz Pro")).toBe("pro");
    expect(planFromProductName("Team plan")).toBe("team");
    expect(planFromProductName("Professional")).toBeNull();
    const out = choosePrices([
      price("pri_1", "CalBuz Pro", "month"),
      price("pri_2", "CalBuz Pro", "year", "8000"),
      price("pri_3", "CalBuz Team", "month", "1600"),
      price("pri_4", "CalBuz Team", "year", "16000", "archived"),
    ]);
    expect(out.map((p) => `${p.plan}/${p.interval}=${p.priceId}:${p.amountMinor}`)).toEqual([
      "pro/month=pri_1:800",
      "pro/year=pri_2:8000",
      "team/month=pri_3:1600",
    ]);
  });
  it("uses set price ids first", () => {
    const out = choosePrices([price("pri_1", "CalBuz Pro", "month"), price("pri_9", "Other", "month", "500")], {
      PADDLE_PRICE_PRO_MONTHLY: "pri_9",
    });
    expect(out.find((p) => p.plan === "pro" && p.interval === "month")?.priceId).toBe("pri_9");
  });
});
