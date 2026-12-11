import { describe, expect, it } from "vitest";
import { changeLabel, parseRange, rangeDays, rangeQuery } from "./admin-range";
import { looksLikeEmail, maskEmail, maskPhone, shortId } from "./mask";
import { safeNext } from "./safe-next";
import { PERMISSIONS, ROLE_PERMISSIONS, parseAdminEmails, roleCan } from "./staff-roles";
import { explainSlot } from "./slot-explain";
import type { AvailabilityInput } from "./availability";

describe("staff roles", () => {
  it("gives the owner every permission", () => {
    for (const p of PERMISSIONS) expect(roleCan("owner", p)).toBe(true);
  });
  it("keeps analysts to the overview", () => {
    expect([...ROLE_PERMISSIONS.analyst]).toEqual(["overview.view"]);
    expect(roleCan("analyst", "customers.view")).toBe(false);
    expect(roleCan("analyst", "activity.view")).toBe(false);
  });
  it("lets only owner and support reveal contact details", () => {
    const can = (["owner", "operations", "support", "finance", "analyst"] as const).filter((r) => roleCan(r, "customers.reveal"));
    expect(can).toEqual(["owner", "support"]);
  });
  it("keeps billing to owner and finance, and the staff audit to the owner", () => {
    expect(roleCan("finance", "billing.view")).toBe(true);
    expect(roleCan("support", "billing.view")).toBe(false);
    expect(roleCan("operations", "billing.view")).toBe(false);
    for (const r of ["operations", "support", "finance", "analyst"] as const) expect(roleCan(r, "audit.view")).toBe(false);
  });
  it("lets operations, not finance, check booking failures", () => {
    expect(roleCan("operations", "bookings.diagnose")).toBe(true);
    expect(roleCan("finance", "bookings.view")).toBe(false);
  });
});

describe("ADMIN_EMAILS", () => {
  it("reads commas, semicolons and spaces, ignoring case", () => {
    expect([...parseAdminEmails(" Owner@Gmail.com, ops@example.org;x@y.co  z@w.io ")]).toEqual([
      "owner@gmail.com",
      "ops@example.org",
      "x@y.co",
      "z@w.io",
    ]);
  });
  it("is empty when unset and drops things that aren't addresses", () => {
    expect(parseAdminEmails(undefined).size).toBe(0);
    expect(parseAdminEmails("").size).toBe(0);
    expect([...parseAdminEmails("admin, @gmail.com, a@b, *@gmail.com, gmail.com x@y.co")]).toEqual(["x@y.co"]);
  });
});

describe("masking", () => {
  it("masks emails and phones", () => {
    expect(maskEmail("sara@example.com")).toBe("s•••@example.com");
    expect(maskEmail(null)).toBe("—");
    expect(maskEmail("nope")).toBe("•••");
    expect(maskPhone("+92 300 1234567")).toBe("•••567");
    expect(maskPhone("123")).toBe("•••");
    expect(shortId("0123456789abcdef")).toBe("01234567");
  });
  it("spots emails so they never go into a URL", () => {
    expect(looksLikeEmail(" a@b.co ")).toBe(true);
    expect(looksLikeEmail("acme-studio")).toBe(false);
  });
});

describe("safeNext", () => {
  it("keeps same-site paths only", () => {
    expect(safeNext("/admin")).toBe("/admin");
    expect(safeNext("//evil.example")).toBeNull();
    expect(safeNext("/\\evil.example")).toBeNull();
    expect(safeNext("https://evil.example")).toBeNull();
    expect(safeNext(undefined)).toBeNull();
    expect(safeNext("/" + "a".repeat(400))).toHaveLength(300);
  });
});

describe("report ranges", () => {
  const now = new Date("2026-12-11T15:30:00Z");
  it("defaults to the last 7 whole UTC days with an equal previous period", () => {
    const r = parseRange({}, now);
    expect(r.preset).toBe("7d");
    expect([r.firstDay, r.lastDay, r.days]).toEqual(["2026-12-05", "2026-12-11", 7]);
    expect(r.from.toISOString()).toBe("2026-12-05T00:00:00.000Z");
    expect(r.to.toISOString()).toBe("2026-12-12T00:00:00.000Z");
    expect(r.prevFrom.toISOString()).toBe("2026-11-28T00:00:00.000Z");
    expect(r.prevTo).toEqual(r.from);
    expect(rangeDays(r)).toHaveLength(7);
    expect(rangeQuery(r)).toBe("range=7d");
  });
  it("handles today and yesterday", () => {
    expect(parseRange({ range: "today" }, now).days).toBe(1);
    const y = parseRange({ range: "yesterday" }, now);
    expect([y.firstDay, y.lastDay]).toEqual(["2026-12-10", "2026-12-10"]);
  });
  it("caps custom ranges at today and at a year", () => {
    const r = parseRange({ range: "custom", from: "2026-12-01", to: "2027-03-01" }, now);
    expect(r.lastDay).toBe("2026-12-11");
    expect(rangeQuery(r)).toBe("range=custom&from=2026-12-01&to=2026-12-11");
    expect(parseRange({ range: "custom", from: "2020-01-01", to: "2026-12-11" }, now).days).toBe(366);
  });
  it("ignores malformed custom ranges", () => {
    expect(parseRange({ range: "custom", from: "x", to: "2026-12-01" }, now).preset).toBe("7d");
    expect(parseRange({ range: "custom", from: "2026-12-05", to: "2026-12-01" }, now).preset).toBe("7d");
  });
  it("labels change honestly", () => {
    expect(changeLabel(12, 10, "count")).toBe("+2");
    expect(changeLabel(10, 12, "count")).toBe("-2");
    expect(changeLabel(5, 0, "percent")).toBeNull();
    expect(changeLabel(11, 10, "percent")).toBe("+10.0%");
  });
});

describe("explainSlot", () => {
  const TZ = "Asia/Karachi"; // UTC+5
  const input = (o: Partial<AvailabilityInput> = {}): AvailabilityInput => ({
    business: { timezone: TZ, minNoticeMinutes: 60, bookingWindowDays: 30, slotIncrementMinutes: 30, fridayBreak: { startMinute: 13 * 60, endMinute: 14 * 60 + 30 } },
    service: { id: "svc", durationMinutes: 60, bufferBeforeMinutes: 0, bufferAfterMinutes: 0, capacity: 1 },
    businessHours: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 600, endMinute: 1080 })),
    businessOverrides: [],
    closedDates: [],
    resources: [{ id: null }],
    bookings: [],
    now: new Date("2026-12-13T04:00:00Z"),
    fromDate: "2026-12-14",
    days: 1,
    ...o,
  });
  const failing = (e: ReturnType<typeof explainSlot>) => e.checks.filter((c) => c.state === "fail").map((c) => c.id);

  it("agrees with the booking page for an open time", () => {
    const e = explainSlot(input(), new Date("2026-12-14T05:00:00Z")); // Mon 10:00
    expect(e.available).toBe(true);
    expect(failing(e)).toEqual([]);
    expect(e.openMinutes[0]).toBe(600);
  });
  it("names an existing booking as the blocker", () => {
    const e = explainSlot(
      input({ bookings: [{ staffId: null, serviceId: "svc", start: new Date("2026-12-14T05:00:00Z"), end: new Date("2026-12-14T06:00:00Z") }] }),
      new Date("2026-12-14T05:30:00Z"),
    );
    expect(e.available).toBe(false);
    expect(failing(e)).toEqual(["busy_business", "result"]);
  });
  it("names the Friday break, holidays and the time grid", () => {
    expect(failing(explainSlot(input(), new Date("2026-12-18T08:00:00Z")))).toContain("break");
    expect(failing(explainSlot(input({ closedDates: ["2026-12-14"] }), new Date("2026-12-14T05:00:00Z")))).toContain("holiday");
    expect(failing(explainSlot(input(), new Date("2026-12-14T05:10:00Z")))).toContain("grid_business");
  });
  it("names minimum notice and the booking window", () => {
    expect(failing(explainSlot(input(), new Date("2026-12-12T05:00:00Z")))).toContain("window");
    expect(failing(explainSlot(input({ now: new Date("2026-12-14T04:30:00Z") }), new Date("2026-12-14T05:00:00Z")))).toContain("notice");
  });
});
