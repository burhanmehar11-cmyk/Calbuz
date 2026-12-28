import { describe, expect, it } from "vitest";
import type { Booking } from "@/db/schema";
import { cleanBillTo, cleanLabel, clientMayInvoice, clientMayRedo, invoiceable, invoiceLines, invoiceState, invoiceTitle, labelAfter, paidOf, periodDays, readInvoiceSettings, usedAhead } from "./invoices";
import { withTax } from "./tax";

const at = (iso: string) => new Date(iso);
const booking = {
  status: "confirmed", source: "online", packageRootId: null, packageSize: null, paymentStatus: "pay_at_visit", attendance: "unknown", amountPaidMinor: 0,
  extras: null, discountedTotal: null, startAt: at("2028-01-12T13:00:00Z"), endAt: at("2028-01-12T14:15:00Z"),
} as unknown as Booking;
const b = (over: Partial<Booking>) => ({ ...booking, ...over });

describe("numbers", () => {
  it("takes what ends in digits", () => {
    expect(["INV-1001", " 2028/001 ", "A 7", "№12", "RE.2028-9"].map(cleanLabel)).toEqual(["INV-1001", "2028/001", "A 7", null, "RE.2028-9"]);
    for (const no of ["", "INV", "INV-", "12a", "-5", "<b>1", `${"A".repeat(30)}1`, null]) expect(cleanLabel(no)).toBeNull();
  });
  it("counts up and keeps the zeros", () => {
    expect(["INV-1001", "INV-0099", "INV-999", "2028-001", "7", "RE2028-09"].map(labelAfter)).toEqual(["INV-1002", "INV-0100", "INV-1000", "2028-002", "8", "RE2028-10"]);
  });
  it("sees numbers in use that it would run into", () => {
    expect(usedAhead("INV-1005", ["INV-1001", "INV-1004", "OLD-2000"])).toBeNull();
    expect(usedAhead("INV-1003", ["INV-1001", "INV-1004", "inv-1007"])).toBe("inv-1007");
    expect(usedAhead("INV-1004", ["INV-1004"])).toBe("INV-1004");
    expect(usedAhead("INV-1", [])).toBeNull();
  });
});

describe("which bookings", () => {
  const now = at("2028-01-10T00:00:00Z");
  const on = { clients: true };
  it("has invoices for confirmed ones that cost something", () => {
    expect(invoiceable(booking, 5000)).toBe(true);
    expect(invoiceable(booking, 0)).toBe(false);
    for (const over of [{ status: "pending_approval" }, { status: "cancelled" }, { source: "imported" }, { packageRootId: "x" }] as Partial<Booking>[]) expect(invoiceable(b(over), 5000)).toBe(false);
  });
  it("lets clients take theirs once it's paid or the visit is over", () => {
    expect(clientMayInvoice(on, booking, 5000, now)).toBe(false);
    expect(clientMayInvoice(on, b({ paymentStatus: "paid" }), 5000, now)).toBe(true);
    expect(clientMayInvoice(on, booking, 5000, at("2028-01-12T14:15:00Z"))).toBe(true);
    expect(clientMayInvoice(on, b({ attendance: "no_show" }), 5000, at("2028-01-13T00:00:00Z"))).toBe(false);
    expect(clientMayInvoice({ clients: false }, b({ paymentStatus: "paid" }), 5000, now)).toBe(false);
    expect(clientMayInvoice(null, b({ paymentStatus: "paid" }), 5000, now)).toBe(false);
  });
  it("lets them add their details once, for a month", () => {
    const made = { buyer: { name: "Ann", details: "" }, createdAt: at("2028-01-01T00:00:00Z"), voidedAt: null };
    expect(clientMayRedo(on, made, now)).toBe(true);
    expect(clientMayRedo(on, { ...made, buyer: { name: "Ann", details: "1 High St" } }, now)).toBe(false);
    expect(clientMayRedo(on, made, at("2028-02-01T00:00:00Z"))).toBe(false);
    expect(clientMayRedo(on, { ...made, voidedAt: now }, now)).toBe(false);
    expect(clientMayRedo(null, made, now)).toBe(false);
  });
});

describe("lines", () => {
  const service = { name: "Massage", durationMinutes: 60 };
  const extras = [{ id: "oil1", name: "Warm oil", priceMinor: 500, minutes: 15, quantity: 2 }, { id: "tea1", name: "Tea", priceMinor: 0, minutes: 0, quantity: 1 }];
  it("lists the service and its extras", () => {
    const { total, tax } = withTax(6000, null);
    expect(invoiceLines(b({ extras }), service, total, tax, "2028-01-12", "UTC")).toEqual([
      { text: "Massage", note: "12 January 2028, 1:00 PM · 1 h 15 min", quantity: 1, amountMinor: 5000 },
      { text: "Warm oil", note: null, quantity: 2, amountMinor: 1000 },
      { text: "Tea", note: null, quantity: 1, amountMinor: 0 },
    ]);
  });
  it("keeps the prices' own terms: without a tax that comes on top, with one that's in them", () => {
    for (const included of [true, false]) {
      const { total, tax } = withTax(6000, { included, lines: [{ name: "VAT", rate: 20_000 }] });
      const lines = invoiceLines(b({ extras }), service, total, tax, "2028-01-12", "UTC");
      expect(lines.map((l) => l.amountMinor)).toEqual([5000, 1000, 0]);
    }
  });
  it("says when a discount came off, and what a package holds", () => {
    expect(invoiceLines(b({ discountedTotal: 4000 }), service, 4000, null, "2028-01-12", "UTC")[0]).toMatchObject({ note: "12 January 2028, 1:00 PM · 1 h 15 min · price after discount", amountMinor: 4000 });
    expect(invoiceLines(b({ packageSize: 10 }), service, 40_000, null, "2028-01-12", "UTC")[0].note).toBe("10 sessions of 1 hour");
  });
});

describe("how it stands", () => {
  const invoice = { totalMinor: 6000, dueOn: "2028-01-20", voidedAt: null };
  it("follows the booking's payments", () => {
    expect(paidOf(invoice, b({ paymentStatus: "paid", amountPaidMinor: 100 }))).toBe(6000);
    expect(paidOf(invoice, b({ amountPaidMinor: 9000 }))).toBe(6000);
    expect(paidOf(invoice, null)).toBe(0);
    expect(invoiceState(invoice, booking, "2028-01-15")).toBe("open");
    expect(invoiceState(invoice, b({ paymentStatus: "deposit_paid", amountPaidMinor: 2000 }), "2028-01-15")).toBe("part");
    expect(invoiceState(invoice, b({ paymentStatus: "paid" }), "2028-02-15")).toBe("paid");
    expect(invoiceState(invoice, b({ amountPaidMinor: 2000 }), "2028-01-20")).toBe("part");
    expect(invoiceState(invoice, b({ amountPaidMinor: 2000 }), "2028-01-21")).toBe("overdue");
    expect(invoiceState({ ...invoice, dueOn: null }, booking, "2030-01-01")).toBe("open");
    expect(invoiceState(invoice, b({ status: "cancelled" }), "2028-02-15")).toBe("off");
    expect(invoiceState({ ...invoice, voidedAt: at("2028-01-13T00:00:00Z") }, b({ paymentStatus: "paid" }), "2028-01-15")).toBe("void");
  });
});

describe("its title", () => {
  it("is a tax invoice only when there's tax on it", () => {
    const seller = { name: "Glow", details: "", taxNumber: null, taxTitle: true };
    expect(invoiceTitle({ seller, taxMinor: 100 })).toBe("Tax invoice");
    expect(invoiceTitle({ seller, taxMinor: 0 })).toBe("Invoice");
    expect(invoiceTitle({ seller: { ...seller, taxTitle: false }, taxMinor: 100 })).toBe("Invoice");
  });
});

describe("periods", () => {
  it("knows their first and last day", () => {
    const days = (id: string, today = "2028-02-15") => Object.values(periodDays(id, today) ?? {}).join(" ");
    expect(days("month")).toBe("2028-02-01 2028-02-29");
    expect(days("last-month")).toBe("2028-01-01 2028-01-31");
    expect(days("last-month", "2028-01-15")).toBe("2027-12-01 2027-12-31");
    expect(days("quarter")).toBe("2028-01-01 2028-03-31");
    expect(days("last-quarter")).toBe("2027-10-01 2027-12-31");
    expect(days("last-quarter", "2028-12-31")).toBe("2028-07-01 2028-09-30");
    expect(days("year")).toBe("2028-01-01 2028-12-31");
    expect(days("last-year")).toBe("2027-01-01 2027-12-31");
    expect([periodDays("", "2028-02-15"), periodDays("toString", "2028-02-15"), periodDays("x", "2028-02-15")]).toEqual([null, null, null]);
  });
});

describe("what people type", () => {
  it("tidies up who it's for", () => {
    expect(cleanBillTo({ name: "  Acme   Ltd ", details: " 1 High St \r\n\r\n\r\n London  " })).toEqual({ name: "Acme Ltd", details: "1 High St\n\nLondon" });
    expect(cleanBillTo({ name: " ", details: "x" })).toHaveProperty("error");
    expect((cleanBillTo({ name: "A".repeat(200), details: "B".repeat(900) }) as { name: string; details: string }).details).toHaveLength(400);
  });
  it("reads the owner's settings", () => {
    const form = (fields: Record<string, string>) => {
      const fd = new FormData();
      for (const [k, v] of Object.entries({ name: "Glow Ltd", details: "1 High St", next: "INV-7", days: "14", ...fields })) fd.set(k, v);
      return readInvoiceSettings(fd);
    };
    expect(form({ clients: "on", taxNumber: " GB 123 " })).toEqual({ settings: { name: "Glow Ltd", details: "1 High St", taxNumber: "GB 123", taxTitle: false, days: 14, note: null, clients: true }, auto: false, next: "INV-7" });
    expect(form({ days: "", auto: "on", note: "Thanks!" })).toMatchObject({ settings: { days: null, note: "Thanks!", clients: false }, auto: true });
    expect(form({ days: "0" })).toMatchObject({ settings: { days: 0 } });
    expect(form({ days: "5" })).toMatchObject({ settings: { days: null } });
    expect(form({ name: " " })).toHaveProperty("error");
    expect(form({ next: "INV" })).toHaveProperty("error");
  });
});
