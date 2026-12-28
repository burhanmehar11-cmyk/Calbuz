import { describe, expect, it } from "vitest";
import type { TaxSettings } from "@/db/schema";
import { bookingTax, priceLabel, readRate, readTax, taxFor, taxLabel, taxOnTop, taxText, withTax } from "./tax";

const vat = (included: boolean, rate = 20_000): TaxSettings => ({ included, lines: [{ name: "VAT", rate }] });
const quebec = (included: boolean): TaxSettings => ({ included, lines: [{ name: "GST", rate: 5_000 }, { name: "QST", rate: 9_975 }] });

describe("rates", () => {
  it("reads what people type", () => {
    expect([readRate("20"), readRate("20%"), readRate(" 8.875 % "), readRate("8,875"), readRate("9.975"), readRate("100")]).toEqual([20_000, 20_000, 8_875, 8_875, 9_975, 100_000]);
  });
  it("refuses what isn't a rate", () => {
    for (const no of ["", "0", "0.0", "-5", "abc", "101", "1000", "5.1234", "5..1", null, undefined]) expect(readRate(no)).toBeNull();
  });
  it("writes them back", () => {
    expect(taxLabel({ name: "QST", rate: 9_975 })).toBe("QST 9.975%");
    expect(taxLabel({ name: "VAT", rate: 20_000 })).toBe("VAT 20%");
  });
});

describe("withTax", () => {
  it("adds it to a price", () => {
    expect(withTax(5000, vat(false))).toEqual({ total: 6000, taxMinor: 1000, tax: { included: false, lines: [{ name: "VAT", rate: 20_000, minor: 1000 }] } });
  });
  it("finds it in a price", () => {
    expect(withTax(5000, vat(true))).toEqual({ total: 5000, taxMinor: 833, tax: { included: true, lines: [{ name: "VAT", rate: 20_000, minor: 833 }] } });
  });
  it("counts several taxes on the price before tax", () => {
    const added = withTax(10_000, quebec(false));
    expect(added.tax!.lines.map((l) => l.minor)).toEqual([500, 998]);
    expect(added.total).toBe(11_498);
  });
  it("makes the parts add up to what's in the price", () => {
    for (let price = 0; price < 400; price++) {
      for (const tax of [vat(true), quebec(true), { included: true, lines: [{ name: "A", rate: 90_000 }, { name: "B", rate: 10_000 }] }]) {
        const { total, taxMinor, tax: booked } = withTax(price, tax);
        expect(total).toBe(price);
        expect(booked!.lines.reduce((sum, l) => sum + l.minor, 0)).toBe(taxMinor);
        expect(booked!.lines.every((l) => l.minor >= 0)).toBe(true);
      }
    }
  });
  it("leaves a price alone without a tax, and for a service that has none", () => {
    expect(withTax(5000, null)).toEqual({ total: 5000, taxMinor: 0, tax: null });
    expect(withTax(5000, taxFor({ tax: vat(false) }, { taxFree: true }))).toEqual({ total: 5000, taxMinor: 0, tax: { included: false, lines: [] } });
  });
  it("stays exact for the largest prices", () => {
    expect(withTax(2_000_000_000, vat(true)).taxMinor).toBe(333_333_333);
  });
});

describe("bookingTax", () => {
  const service = { taxFree: false };
  it("is what was saved with the booking", () => {
    const saved = withTax(5000, vat(false)).tax;
    expect(bookingTax({ tax: saved }, 6000, { tax: vat(true, 5_000) }, service)).toBe(saved);
    // The service had none then, whatever it has now.
    expect(bookingTax({ tax: { included: true, lines: [] } }, 6000, { tax: vat(true) }, service)!.lines).toEqual([]);
  });
  it("is a part of the agreed price on bookings from before", () => {
    const tax = bookingTax({ tax: null }, 6000, { tax: vat(false) }, service);
    expect(tax).toEqual({ included: true, lines: [{ name: "VAT", rate: 20_000, minor: 1000 }] });
    expect(bookingTax({ tax: null }, 6000, { tax: null }, service)).toBeNull();
    expect(bookingTax({ tax: null }, 6000, { tax: vat(false) }, { taxFree: true })!.lines).toEqual([]);
  });
});

describe("taxOnTop", () => {
  it("is for tax the client pays besides the price", () => {
    const lines = [{ name: "VAT", rate: 20_000, minor: 1000 }];
    expect(taxOnTop({ included: false, lines })).toBe(true);
    expect(taxOnTop({ included: true, lines })).toBe(false);
    expect(taxOnTop({ included: false, lines: [] })).toBe(false);
    expect(taxOnTop(null)).toBe(false);
  });
});

describe("words", () => {
  it("says it in lists only when it comes on top", () => {
    expect(priceLabel(5000, "GBP", vat(false))).toBe("£50 + VAT");
    expect(priceLabel(5000, "CAD", quebec(false))).toBe("$50 + GST + QST");
    expect(priceLabel(5000, "GBP", vat(true))).toBe("£50");
    expect(priceLabel(5000, "GBP", null)).toBe("£50");
    expect(priceLabel(5000, "GBP", { included: false, lines: [] })).toBe("£50");
    expect(priceLabel(0, "GBP", vat(false))).toBe("Free");
  });
  it("says how much it is", () => {
    expect(taxText(withTax(5000, vat(true)).tax, "GBP")).toBe("£8.33 VAT (20%)");
    expect(taxText(withTax(5000, vat(true)).tax, "GBP", 2)).toBe("£16.66 VAT (20%)");
    expect(taxText(withTax(10_000, quebec(false)).tax, "CAD")).toBe("$5 GST (5%) and $9.98 QST (9.975%)");
    expect(taxText(null, "GBP")).toBe("");
  });
});

describe("readTax", () => {
  const form = (mode: string, ...rows: [string, string][]) => {
    const fd = new FormData();
    fd.set("mode", mode);
    for (const [name, rate] of rows) {
      fd.append("taxName", name);
      fd.append("taxRate", rate);
    }
    return readTax(fd);
  };
  it("reads one tax, several, or none", () => {
    expect(form("included", ["VAT", "20"], ["", ""], ["", ""])).toEqual({ tax: vat(true) });
    expect(form("added", [" GST ", "5"], ["QST", "9.975"])).toEqual({ tax: quebec(false) });
    expect(form("none", ["VAT", "20"])).toEqual({ tax: null });
    // A suggested name in a row nobody filled in.
    expect(form("added", ["GST", "5"], ["VAT", ""])).toEqual({ tax: { included: false, lines: [{ name: "GST", rate: 5_000 }] } });
  });
  it("says what's wrong", () => {
    const wrong = (...args: Parameters<typeof form>) => (form(...args) as { error: string }).error;
    expect(wrong("")).toMatch(/choose/);
    expect(wrong("added")).toMatch(/name and the rate/);
    expect(wrong("added", ["VAT", ""])).toMatch(/rate of VAT/);
    expect(wrong("added", ["", "20"])).toMatch(/called/);
    expect(wrong("added", ["VAT", "a lot"])).toMatch(/isn’t a rate/);
    expect(wrong("added", ["VAT", "20"], ["vat", "5"])).toMatch(/twice/);
    expect(wrong("added", ["A very long name for a tax", "20"])).toMatch(/under 20/);
  });
});
