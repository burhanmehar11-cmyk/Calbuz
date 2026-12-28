import { describe, expect, it } from "vitest";
import type { ServiceExtra } from "@/db/schema";
import { bookingTotal, isDeposit } from "./booking-price";
import { cleanExtras, extraCost, extraInputs, extrasMinutes, extrasOf, extrasParam, extrasPrice, extrasText, pickExtras } from "./extras";

const row = (over: Record<string, string> = {}) => ({ id: "aaaa1111", name: "Treatment", note: "", price: "10", minutes: "15", max: "1", ...over });
const extra = (over: Partial<ServiceExtra> = {}): ServiceExtra => ({ id: "aaaa1111", name: "Treatment", note: "", priceMinor: 1000, minutes: 15, max: 3, ...over });

describe("the owner's extras", () => {
  it("keeps good ones, tidied, and drops empty rows", () => {
    expect(cleanExtras([row({ name: "  Deep   treatment " }), row({ id: "bbbb2222", name: "", price: "", minutes: "" })], "USD")).toEqual([
      { id: "aaaa1111", name: "Deep treatment", note: "", priceMinor: 1000, minutes: 15, max: 1 },
    ]);
    expect(cleanExtras([row({ price: "", minutes: "", max: "" })], "USD")).toEqual([{ id: "aaaa1111", name: "Treatment", note: "", priceMinor: 0, minutes: 0, max: 1 }]);
  });
  it("uses the currency's own decimals", () => {
    expect(cleanExtras([row({ price: "10.50" })], "USD")).toMatchObject([{ priceMinor: 1050 }]);
    expect(cleanExtras([row({ price: "1500" })], "JPY")).toMatchObject([{ priceMinor: 1500 }]);
    expect(cleanExtras([row({ price: "15.5" })], "JPY")).toMatch(/number/);
  });
  it("says what's wrong", () => {
    expect(cleanExtras([row({ name: "" })], "USD")).toBe("Give each extra a name.");
    expect(cleanExtras([row(), row({ id: "bbbb2222", name: "treatment" })], "USD")).toMatch(/Two extras/);
    expect(cleanExtras([row({ minutes: "500" })], "USD")).toMatch(/whole minutes/);
    expect(cleanExtras([row({ minutes: "7.5" })], "USD")).toMatch(/whole minutes/);
    expect(cleanExtras([row({ max: "0" })], "USD")).toMatch(/1 to 20/);
    expect(cleanExtras([row({ price: "99999999999" })], "USD")).toMatch(/number/);
    expect(cleanExtras("x", "USD")).toMatch(/check/);
    expect(cleanExtras([row({ id: "'; drop" })], "USD")).toMatch(/check/);
    expect(cleanExtras(Array.from({ length: 13 }, (_, i) => row({ id: `aaaa${1000 + i}`, name: `X${i}` })), "USD")).toMatch(/check/);
  });
  it("adds no time to a class", () => {
    expect(cleanExtras([row()], "USD", "group")).toMatchObject([{ minutes: 0 }]);
    expect(extrasOf({ kind: "group", extras: [extra()] }, { plan: "starter", trialEndsAt: null })).toMatchObject([{ minutes: 0 }]);
  });
  it("goes back into the editor as it was typed", () => {
    expect(extraInputs([extra({ priceMinor: 1950 })], "USD")).toEqual([row({ price: "19.5", max: "3" })]);
  });
});

describe("what's offered", () => {
  const pro = { plan: "starter" as const, trialEndsAt: null };
  it("is a Pro feature, and not for packages", () => {
    expect(extrasOf({ kind: "one_on_one", extras: [extra()] }, pro)).toHaveLength(1);
    expect(extrasOf({ kind: "one_on_one", extras: [extra()] }, { plan: "free", trialEndsAt: null })).toEqual([]);
    expect(extrasOf({ kind: "package", extras: [extra()] }, pro)).toEqual([]);
  });
});

describe("a client's choice", () => {
  const offered = [extra(), extra({ id: "bbbb2222", name: "Blow-dry", priceMinor: 1500, minutes: 30, max: 1 })];
  it("travels as text and comes back with today's prices", () => {
    const raw = extrasParam({ bbbb2222: 1, aaaa1111: 2, cccc3333: 0 });
    expect(raw).toBe("bbbb2222:1,aaaa1111:2");
    const list = pickExtras(offered, raw)!;
    expect(extrasText(list)).toBe("Treatment × 2, Blow-dry");
    expect([extrasPrice(list), extrasMinutes(list)]).toEqual([3500, 60]);
  });
  it("is empty without one", () => {
    expect(pickExtras(offered, "")).toEqual([]);
    expect(pickExtras(offered, null)).toEqual([]);
    expect(pickExtras([], undefined)).toEqual([]);
  });
  it("is refused when it isn't offered, or not that many", () => {
    for (const raw of ["cccc3333:1", "aaaa1111:4", "aaaa1111:0", "bbbb2222:2", "aaaa1111:1,aaaa1111:1", "aaaa1111", "aaaa1111:-1", "aaaa1111:1.5", ",", "x".repeat(500)])
      expect(pickExtras(offered, raw), raw).toBeNull();
  });
  it("says what one costs", () => {
    expect(extraCost(extra(), "USD")).toBe("+$10 · 15 min");
    expect(extraCost(extra({ priceMinor: 0, minutes: 0 }), "USD")).toBe("Free");
  });
});

describe("what a booking costs", () => {
  const service = { priceMinor: 5000 };
  const b = (over = {}) => ({ totalMinor: null, packageSize: null, discountedTotal: null, amountDueMinor: 5000, ...over });
  it("is what was saved", () => {
    expect(bookingTotal(b({ totalMinor: 6500 }), service)).toBe(6500);
    expect(bookingTotal(b({ totalMinor: 0 }), service)).toBe(0);
  });
  it("falls back for older bookings", () => {
    expect(bookingTotal(b({ amountDueMinor: 1000 }), service)).toBe(5000);
    expect(bookingTotal(b({ amountDueMinor: 4000, discountedTotal: 4000 }), service)).toBe(4000);
    expect(bookingTotal(b({ amountDueMinor: 20000, packageSize: 5 }), service)).toBe(20000);
  });
  it("knows a deposit from the full price", () => {
    expect(isDeposit(b({ amountDueMinor: 1000 }), service)).toBe(true);
    expect(isDeposit(b(), service)).toBe(false);
    expect(isDeposit(b({ amountDueMinor: 5000, totalMinor: 6500 }), service)).toBe(true);
    expect(isDeposit(b({ amountDueMinor: 4000, discountedTotal: 4000 }), service)).toBe(false);
  });
});
