import { describe, expect, it } from "vitest";
import { memberPrice, quarterOf } from "./members";

const svc = { priceMinor: 5000, depositMinor: 0, memberDiscountPercent: 20, memberFreePerQuarter: 1 };

describe("memberPrice", () => {
  it("gives the free booking first, then the discount", () => {
    expect(memberPrice(svc, 0)).toEqual({ perk: "free", totalMinor: 0 });
    expect(memberPrice(svc, 1)).toEqual({ perk: "discount", totalMinor: 4000 });
  });
  it("counts free bookings even on a free service", () => {
    expect(memberPrice({ ...svc, priceMinor: 0, memberDiscountPercent: null }, 0)).toEqual({ perk: "free", totalMinor: 0 });
    expect(memberPrice({ ...svc, priceMinor: 0, memberDiscountPercent: null }, 1)).toEqual({ perk: null, totalMinor: 0 });
  });
  it("leaves deposit services and services without perks at full price", () => {
    expect(memberPrice({ ...svc, depositMinor: 1000, memberFreePerQuarter: null }, 0)).toEqual({ perk: null, totalMinor: 5000 });
    expect(memberPrice({ ...svc, memberDiscountPercent: null, memberFreePerQuarter: null }, 0)).toEqual({ perk: null, totalMinor: 5000 });
  });
});

describe("quarterOf", () => {
  it("uses the business's time zone", () => {
    // 1 April 03:00 UTC is still 31 March in New York: Q1.
    const q = quarterOf(new Date("2027-04-01T03:00:00Z"), "America/New_York");
    expect(q.label).toBe("Q1 2027");
    expect(q.start.toISOString()).toBe("2027-01-01T05:00:00.000Z");
    expect(q.end.toISOString()).toBe("2027-04-01T04:00:00.000Z");
  });
  it("rolls over the year in Q4", () => {
    const q = quarterOf(new Date("2026-12-23T12:00:00Z"), "UTC");
    expect(q.label).toBe("Q4 2026");
    expect(q.end.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});
