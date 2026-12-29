import { describe, expect, it } from "vitest";
import type { Booking, CommissionTerms, TaxSettings } from "@/db/schema";
import { commissionLines, earned, payPeriods, readTerms, reportDays, sameTerms, termsOn, termsText, visitWorth, type DoneVisit } from "./commission";

const percent = (p: number, services: CommissionTerms["services"] = []): CommissionTerms => ({ rate: { kind: "percent", value: p * 1000 }, services });
const fixed = (value: number): CommissionTerms => ({ rate: { kind: "fixed", value }, services: [] });
const service = { priceMinor: 6000, taxFree: false };
const paid = (over: Partial<Booking> = {}) =>
  ({ totalMinor: 6000, packageSize: null, discountedTotal: null, amountDueMinor: 0, tax: null, paymentStatus: "none", ...over }) as Booking;

describe("rates over time", () => {
  const history = [{ fromDay: "2027-01-10", terms: percent(45) }, { fromDay: "2026-12-01", terms: percent(40) }];
  it("uses the latest one that has started", () => {
    expect(["2026-11-30", "2026-12-01", "2027-01-09", "2027-01-10"].map((d) => termsOn(history, d)?.rate.value ?? null)).toEqual([null, 40000, 40000, 45000]);
  });
  it("knows when nothing changed", () => {
    const [a, b] = [{ id: "a", rate: { kind: "none", value: 0 } as const }, { id: "b", rate: { kind: "fixed", value: 500 } as const }];
    expect(sameTerms(percent(40, [a, b]), percent(40, [b, a]))).toBe(true);
    expect(sameTerms(percent(40, [a]), percent(40, [b]))).toBe(false);
  });
});

describe("visitWorth", () => {
  const vat = (included: boolean): TaxSettings => ({ included, lines: [{ name: "VAT", rate: 20000 }] });
  it("leaves tax out", () => {
    expect(visitWorth(paid(), null, service, { tax: null }).net).toBe(6000);
    // From before the tax was set up: it's in the price they agreed on.
    expect(visitWorth(paid(), null, service, { tax: vat(false) }).net).toBe(5000);
    expect(visitWorth(paid({ totalMinor: 7200, tax: { included: false, lines: [{ name: "VAT", rate: 20000, minor: 1200 }] } }), null, service, { tax: null }).net).toBe(6000);
  });
  it("gives each session its part of a package", () => {
    const root = paid({ totalMinor: 45000, packageSize: 10, paymentStatus: "paid" });
    expect(visitWorth(root, null, service, { tax: null }).net).toBe(4500);
    expect(visitWorth(paid({ totalMinor: 0 }), root, service, { tax: null })).toEqual({ net: 4500, owing: false });
  });
  it("sees what is still to pay", () => {
    expect((["none", "paid", "due", "deposit_paid", "pay_at_visit"] as const).map((paymentStatus) => visitWorth(paid({ paymentStatus }), null, service, { tax: null }).owing)).toEqual([false, false, true, true, true]);
  });
});

describe("commissionLines", () => {
  const at = new Date("2026-12-10T10:00:00Z");
  const visit = (over: Partial<DoneVisit> = {}): DoneVisit => ({ code: 1, startAt: at, serviceId: "s", service: "Cut", client: "Sara", people: ["ana"], net: 5000, ...over });
  const from = (terms: CommissionTerms) => [{ fromDay: "2026-12-01", terms }];
  it("takes a part of the price, or an amount for each visit", () => {
    const lines = commissionLines([visit(), visit({ people: ["ben"], code: 2 }), visit({ people: ["cy"], code: 3 })], new Map([["ana", from(percent(40))], ["ben", from(fixed(1000))]]), "UTC");
    expect(["ana", "ben", "cy"].map((id) => [lines.get(id)![0].commission, lines.get(id)![0].rate?.kind ?? null])).toEqual([[2000, "percent"], [1000, "fixed"], [0, null]]);
  });
  it("counts a class once, with everyone in it", () => {
    const seats = [visit({ client: "A" }), visit({ client: "B", code: 2 }), visit({ client: "C", code: 3, startAt: new Date("2026-12-10T12:00:00Z") })];
    const own = (terms: CommissionTerms) => commissionLines(seats, new Map([["ana", from(terms)]]), "UTC").get("ana")!;
    expect(own(fixed(3000)).map((l) => [l.clients.join(), l.share, l.commission])).toEqual([["A,B", 10000, 3000], ["C", 5000, 3000]]);
    expect(own(percent(50)).map((l) => l.commission)).toEqual([5000, 2500]);
  });
  it("shares the price of a visit that several people did", () => {
    const lines = commissionLines([visit({ people: ["ana", "ben"] })], new Map([["ana", from(percent(40))], ["ben", from(fixed(1000))]]), "UTC");
    expect([lines.get("ana")![0], lines.get("ben")![0]].map((l) => [l.share, l.together, l.commission])).toEqual([[2500, 2, 1000], [2500, 2, 1000]]);
  });
  it("uses a service's own rate, and the day where the business is", () => {
    const own = percent(40, [{ id: "s", rate: { kind: "none", value: 0 } }]);
    expect(commissionLines([visit()], new Map([["ana", from(own)]]), "UTC").get("ana")![0].commission).toBe(0);
    // 30 November in London is already 1 December in Karachi.
    const late = visit({ startAt: new Date("2026-11-30T20:00:00Z") });
    expect(["UTC", "Asia/Karachi"].map((tz) => commissionLines([late], new Map([["ana", from(percent(40))]]), tz).get("ana")![0].commission)).toEqual([0, 2000]);
  });
  it("rounds once, at the end", () => expect(earned({ kind: "percent", value: 40000 }, 10000 / 3)).toBe(1333));
});

describe("days", () => {
  it("offers weeks from Monday, and months", () => {
    expect(payPeriods("2027-01-03").map((p) => `${p.from} ${p.to}`)).toEqual(["2026-12-28 2027-01-03", "2026-12-21 2026-12-27", "2027-01-01 2027-01-31", "2026-12-01 2026-12-31"]);
  });
  it("reads what was asked, up to a year", () => {
    const month = { from: "2026-12-01", to: "2026-12-31" };
    for (const raw of [{}, { from: "x", to: "y" }, { from: "2026-12-09", to: "2026-12-01" }]) expect(reportDays(raw, "2026-12-29")).toEqual(month);
    expect(reportDays({ from: "2026-12-07", to: "2026-12-13" }, "2026-12-29")).toEqual({ from: "2026-12-07", to: "2026-12-13" });
    expect(reportDays({ from: "2025-01-01", to: "2026-12-31" }, "2026-12-29")).toEqual({ from: "2025-01-01", to: "2026-01-01" });
  });
});

describe("the owner's form", () => {
  const services = [{ id: "s1", name: "Cut" }, { id: "s2", name: "Massage" }];
  const read = (fields: [string, string][]) => {
    const fd = new FormData();
    for (const [k, v] of fields) fd.append(k, v);
    return readTerms(fd, services, "GBP", "2026-12-29");
  };
  const day: [string, string] = ["fromDay", "2026-12-01"];
  const extra = (id: string, kind: string, value: string): [string, string][] => [["service", id], ["serviceKind", kind], ["serviceValue", value]];
  it("reads a rate and the services with their own", () => {
    const terms: CommissionTerms = { rate: { kind: "percent", value: 40000 }, services: [{ id: "s2", rate: { kind: "fixed", value: 1050 } }, { id: "s1", rate: { kind: "none", value: 0 } }] };
    expect(read([["kind", "percent"], ["value", "40%"], ...extra("s2", "fixed", "10.50"), ...extra("s1", "none", ""), ...extra("", "percent", ""), day])).toEqual({ fromDay: "2026-12-01", terms });
    expect(termsText(terms, new Map(services.map((s) => [s.id, s.name])), "GBP")).toBe("40%, Massage £10.50 a visit, Cut nothing");
    expect(termsText({ rate: { kind: "none", value: 0 }, services: [{ id: "gone", rate: terms.rate }] }, new Map(), "GBP")).toBe("No commission");
  });
  it("says what's wrong", () => {
    const error = (fields: [string, string][]) => (read(fields) as { error?: string }).error;
    expect(error([["kind", "percent"], ["value", "140"], day])).toMatch(/isn’t a percentage/);
    expect(error([["kind", "fixed"], ["value", ""], day])).toMatch(/Enter the amount/);
    expect(error([["kind", "x"], day])).toMatch(/choose how/);
    expect(error([["kind", "none"], ...extra("s1", "percent", "5"), ...extra("s1", "percent", "6"), day])).toMatch(/there twice/);
    expect(error([["kind", "none"], ...extra("zz", "percent", "5"), day])).toMatch(/Choose a service/);
    expect(error([["kind", "none"], ["fromDay", "2026-02-31"]])).toMatch(/Choose the day/);
    expect(error([["kind", "none"], ["fromDay", "2029-01-01"]])).toMatch(/next year/);
  });
});
