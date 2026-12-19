import { describe, expect, it } from "vitest";
import { enabledConnections, hasPro, hasTeam, onTrial } from "./access";
import { discountedPrice, durationChoices, rotateAfter, weeklyStarts } from "./booking-options";
import { parseServices } from "./import-services";

describe("Pro trials and downgrades", () => {
  const trial = { plan: "free", trialEndsAt: new Date("2026-12-20T09:00Z") } as const;
  it("ends at the exact instant and never overrides a subscription", () => {
    const end = trial.trialEndsAt.getTime();
    expect(onTrial(trial, end - 1)).toBe(true);
    expect(onTrial(trial, end)).toBe(false);
    expect(onTrial({ ...trial, paddleSubscriptionId: "sub" }, end - 1)).toBe(false);
    expect(hasTeam(trial)).toBe(false);
    expect(hasPro({ plan: "starter", trialEndsAt: new Date(0) })).toBe(true);
  });
  it("selects the oldest shared calendar consistently even when broken", () => {
    const oldest = { id: "a", provider: "outlook_calendar", staffId: null, createdAt: new Date(100), status: "broken" };
    const newer = { ...oldest, id: "b", provider: "google_calendar", status: "active" };
    const video = { ...oldest, id: "z", provider: "zoom", createdAt: new Date(0) };
    const team = { ...newer, id: "c", staffId: "1", createdAt: new Date(0) };
    const rows = [team, newer, video, oldest];
    expect(enabledConnections({ plan: "free" }, rows)).toEqual([oldest]);
    expect(enabledConnections({ plan: "starter" }, rows)).toEqual([newer, video, oldest]);
    expect(enabledConnections({ plan: "business" }, rows)).toEqual(rows);
    expect(enabledConnections({ plan: "free" }, [team, video])).toEqual([]);
  });
});

describe("Booking options", () => {
  it("preserves local start time across daylight saving changes", () => {
    const weeks = weeklyStarts(new Date("2026-03-01T14:00Z"), 3, "America/New_York");
    expect(weeks?.map((date) => date.toISOString())).toEqual([
      "2026-03-01T14:00:00.000Z",
      "2026-03-08T13:00:00.000Z",
      "2026-03-15T13:00:00.000Z",
    ]);
    expect(weeklyStarts(new Date("2026-03-01T07:30Z"), 2, "America/New_York")).toBeNull();
  });
  it("applies a percentage to minor units and refuses deposits", () => {
    const offer = { couponCode: "LESS", couponPercent: 25, priceMinor: 999, depositMinor: 0 };
    expect(discountedPrice(offer, " less ")).toBe(749);
    expect(discountedPrice(offer, "no")).toBeNull();
    expect(discountedPrice({ ...offer, depositMinor: 1 }, "LESS")).toBeNull();
    expect(discountedPrice({ ...offer, priceMinor: 1 }, "LESS")).toBe(1);
  });
  it("cycles after the last host without changing the resource list", () => {
    const hosts = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(rotateAfter(hosts, "b").map((h) => h.id)).toEqual(["c", "a", "b"]);
    expect(rotateAfter(hosts, "gone")).toEqual(hosts);
    expect(rotateAfter(hosts, "c")).toEqual(hosts);
  });
});

describe("Service imports", () => {
  it("keeps only supported event type fields", () => {
    expect(
      parseServices(
        JSON.stringify({ collection: [{ name: "Lessons", duration: 30, description_plain: "Plan", price: 500 }] }),
      ),
    ).toEqual([{ name: "Lessons", durationMinutes: 30, description: "Plan" }]);
    expect(
      parseServices(JSON.stringify({ data: [{ title: "Review", duration_minutes: 15, description: "<b>Short</b>" }] })),
    ).toEqual([{ name: "Review", durationMinutes: 15, description: "Short" }]);
  });
  it("handles CSV quotes, commas and line breaks", () => {
    expect(parseServices('name,duration,description\r\n"Writing, level 1",45,"Say ""hi""\nand begin"')).toEqual([
      { name: "Writing, level 1", durationMinutes: 45, description: 'Say "hi"\nand begin' },
    ]);
  });
  it("rejects malformed input and oversized batches", () => {
    expect(() => parseServices('name,duration\n"Broken,20')).toThrow();
    expect(() => parseServices("name,duration\nToo short,2")).toThrow();
    expect(() => parseServices("name,duration\n" + "Test,20\n".repeat(101))).toThrow();
  });
});

describe("Duration choices", () => {
  const pro = { plan: "starter" as const, trialEndsAt: null };
  const free = { plan: "free" as const, trialEndsAt: null };
  it("offers extra lengths on Pro 1:1 services only, sorted and unique", () => {
    const svc = { durationMinutes: 60, durationOptions: [90, 30, 60, 3, 900], kind: "one_on_one" as const };
    expect(durationChoices(svc, pro)).toEqual([30, 60, 90]);
    expect(durationChoices(svc, free)).toEqual([60]);
    expect(durationChoices({ ...svc, kind: "group" as const }, pro)).toEqual([60]);
    expect(durationChoices({ ...svc, durationOptions: null }, pro)).toEqual([60]);
  });
});
