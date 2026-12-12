import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { checkoutOrigin, choosePrices, describePriceProblem, PaddleError, planFromProductName, signPaddleBody, verifyPaddleSignature } = await import("./paddle");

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
    expect(planFromProductName("Professional")).toBe("pro");
    expect(planFromProductName("CalBuz Teams")).toBe("team");
    expect(planFromProductName("Business")).toBe("team");
    expect(planFromProductName("Gift card")).toBeNull();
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
  it("falls back to the price's own name or description when the product isn't included", () => {
    const bare = { id: "pri_5", status: "active", billing_cycle: { interval: "month", frequency: 1 }, unit_price: { amount: "800", currency_code: "USD" } };
    const out = choosePrices([
      { ...bare, description: "CalBuz Pro monthly" },
      { ...bare, id: "pri_6", name: "Team yearly", billing_cycle: { interval: "year", frequency: 1 }, unit_price: { amount: "16000", currency_code: "USD" } },
    ]);
    expect(out.map((p) => `${p.plan}/${p.interval}=${p.priceId}`)).toEqual(["pro/month=pri_5", "team/year=pri_6"]);
  });
  it("says what is wrong with the prices", () => {
    expect(describePriceProblem(new PaddleError("Invalid API key", 403, "forbidden"))).toBe("Paddle answered 403 (forbidden): Invalid API key");
    expect(describePriceProblem(null, [])).toMatch(/Pro monthly, Pro yearly, Team monthly, Team yearly/);
    const all = (["pro", "team"] as const).flatMap((plan) =>
      (["month", "year"] as const).map((interval) => ({ plan, interval, priceId: "p", amountMinor: 1, currency: "USD" })),
    );
    expect(describePriceProblem(null, all)).toBeNull();
  });
});

describe("checkoutOrigin", () => {
  it("sends live checkout to the approved website", () => {
    vi.stubEnv("INTEGRATIONS_MOCK", "");
    vi.stubEnv("PADDLE_ENV", "production");
    vi.stubEnv("APP_URL", "");
    expect(checkoutOrigin("calbuz.vercel.app")).toBe("https://www.calbuz.com");
    expect(checkoutOrigin("www.calbuz.com")).toBeNull();
    expect(checkoutOrigin("localhost:3000")).toBeNull();
    vi.stubEnv("APP_URL", "https://calbuz.com/");
    expect(checkoutOrigin("www.calbuz.com")).toBeNull();
    expect(checkoutOrigin("calbuz-git-x.vercel.app")).toBe("https://calbuz.com");
    vi.stubEnv("PADDLE_ENV", "sandbox");
    expect(checkoutOrigin("calbuz.vercel.app")).toBeNull();
    vi.unstubAllEnvs();
  });
});
