import { describe, expect, it } from "vitest";
import { examplePhone, formatPhone, normalizePhone, waDigits } from "./phone";
import { countryInfo, guessCountry } from "./countries";
import { currencySymbol, formatMoney, minorToInput, parseMoneyToMinor, paypalValue, stripeAmount } from "./money";
import {
  addDaysToKey,
  formatDate,
  formatDateKey,
  formatMinutes,
  formatTime,
  isDateKey,
  parseTimeToMinutes,
  weekdayOfKey,
  zonedToUtc,
} from "./time";
import { DEFAULT_TEMPLATES, renderTemplate, resolveTemplate, waLink } from "./whatsapp";
import { buildIcs } from "./ics";
import { countryHolidays, upcomingHolidays } from "./holidays";

describe("phone", () => {
  it.each([
    ["0300 1234567", "+923001234567"],
    ["03001234567", "+923001234567"],
    ["300-1234567", "+923001234567"],
    ["92 300 1234567", "+923001234567"],
    ["+92 300 1234567", "+923001234567"],
    ["0092 300 1234567", "+923001234567"],
    ["+971 50 123 4567", "+971501234567"],
  ])("normalizes %s", (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each(["", "abc", "0423 1234567", "0300 12345", "+1 23"])("rejects %s", (input) => {
    expect(normalizePhone(input)).toBeNull();
  });

  it("formats for display and wa.me", () => {
    expect(formatPhone("+923001234567")).toBe("+92 300 1234567");
    expect(waDigits("+923001234567")).toBe("923001234567");
  });
});

describe("money", () => {
  it("formats PKR the brand way", () => {
    expect(formatMoney(250_000)).toBe("Rs 2,500");
    expect(formatMoney(0)).toBe("Rs 0");
    expect(formatMoney(700, "USD")).toBe("$7");
    expect(formatMoney(1950, "USD")).toBe("$19.50");
  });
  it("parses typed amounts", () => {
    expect(parseMoneyToMinor("2,500")).toBe(250_000);
    expect(parseMoneyToMinor("Rs 500")).toBe(50_000);
    expect(parseMoneyToMinor("")).toBe(0);
    expect(parseMoneyToMinor("1.234")).toBeNull();
  });
});

describe("time", () => {
  it("converts local Karachi time to UTC", () => {
    expect(zonedToUtc("2026-12-15", 15 * 60, "Asia/Karachi").toISOString()).toBe(
      "2026-12-15T10:00:00.000Z",
    );
    expect(zonedToUtc("2026-12-15", 15 * 60, "Asia/Dubai").toISOString()).toBe(
      "2026-12-15T11:00:00.000Z",
    );
  });
  it("formats times and dates", () => {
    const t = new Date("2026-12-15T10:00:00Z");
    expect(formatTime(t, "Asia/Karachi")).toBe("3:00 PM");
    expect(formatDate(t, "Asia/Karachi")).toBe("Tue, 15 Dec");
    expect(formatDateKey("2026-12-15")).toBe("Tue, 15 Dec");
    expect(formatMinutes(0)).toBe("12:00 AM");
    expect(formatMinutes(12 * 60 + 5)).toBe("12:05 PM");
  });
  it("does date-key arithmetic", () => {
    expect(addDaysToKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(weekdayOfKey("2026-12-18")).toBe(5);
    expect(isDateKey("2026-02-30")).toBe(false);
    expect(isDateKey("2026-02-28")).toBe(true);
  });
  it("parses typed times", () => {
    expect(parseTimeToMinutes("15:30")).toBe(930);
    expect(parseTimeToMinutes("3:30 pm")).toBe(930);
    expect(parseTimeToMinutes("12:00 AM")).toBe(0);
    expect(parseTimeToMinutes("13:00 PM")).toBeNull();
  });
});

describe("whatsapp", () => {
  it("builds click-to-chat links", () => {
    expect(waLink("Hi there", "+923001234567")).toBe("https://wa.me/923001234567?text=Hi%20there");
    expect(waLink("Book: https://calbuz.com/x?a=1&b=2")).toBe(
      "https://wa.me/?text=Book%3A%20https%3A%2F%2Fcalbuz.com%2Fx%3Fa%3D1%26b%3D2",
    );
  });
  it("fills template tags and leaves unknown ones", () => {
    expect(
      renderTemplate(DEFAULT_TEMPLATES.en.reminder, {
        service: "Haircut",
        time: "3:00 PM",
        link: "https://calbuz.com/m/abc",
      }),
    ).toBe("Reminder: Haircut tomorrow at 3:00 PM. Reply 1 to confirm, or reschedule: https://calbuz.com/m/abc");
    expect(renderTemplate("Hi [name] [unknown]", {})).toBe("Hi [name] [unknown]");
  });
  it("prefers the owner's saved template", () => {
    const saved = [{ key: "reminder" as const, language: "en" as const, body: "Custom" }];
    expect(resolveTemplate("reminder", "en", saved)).toBe("Custom");
    expect(resolveTemplate("reminder", "roman_ur", saved)).toBe(DEFAULT_TEMPLATES.roman_ur.reminder);
  });
});

describe("ics", () => {
  it("builds a valid invite with alarms", () => {
    const ics = buildIcs(
      {
        uid: "b1@calbuz.com",
        start: new Date("2026-12-15T10:00:00Z"),
        end: new Date("2026-12-15T11:00:00Z"),
        title: "Haircut, Glow Salon",
        location: "Main Boulevard; Gulberg",
      },
      new Date("2026-12-11T00:00:00Z"),
    );
    expect(ics).toContain("DTSTART:20261215T100000Z");
    expect(ics).toContain("SUMMARY:Haircut\\, Glow Salon");
    expect(ics).toContain("LOCATION:Main Boulevard\\; Gulberg");
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect(ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });
});

describe("holidays", () => {
  it("includes fixed and unconfirmed lunar holidays", () => {
    const h = countryHolidays("PK", 2027);
    expect(h.find((x) => x.name === "Independence Day")).toMatchObject({ date: "2027-08-14", confirmed: true });
    expect(h.find((x) => /Eid al-Fitr/.test(x.name))).toMatchObject({ confirmed: false });
    expect(upcomingHolidays("PK", "2026-12-11")[0].date).toBe("2026-12-25");
  });
  it("works for other countries and ignores unknown codes", () => {
    expect(upcomingHolidays("US", "2026-12-11")[0]).toMatchObject({ date: "2026-12-25", confirmed: true });
    expect(countryHolidays("GB", 2027).some((x) => x.name === "Good Friday")).toBe(true);
    expect(countryHolidays("ZZ", 2027)).toEqual([]);
  });
});

describe("worldwide", () => {
  it("reads local numbers by country", () => {
    expect(normalizePhone("07400 123456", "GB")).toBe("+447400123456");
    expect(normalizePhone("(201) 555-0123", "US")).toBe("+12015550123");
    expect(normalizePhone("050 123 4567", "AE")).toBe("+971501234567");
    expect(normalizePhone("+92 300 1234567", "GB")).toBe("+923001234567");
    expect(examplePhone("PK")).toMatch(/^03/);
  });
  it("uses ISO minor units per currency", () => {
    expect(formatMoney(1500, "JPY")).toBe("¥1,500");
    expect(parseMoneyToMinor("1500", "JPY")).toBe(1500);
    expect(parseMoneyToMinor("2.5", "KWD")).toBe(2500);
    expect(parseMoneyToMinor("19.99", "EUR")).toBe(1999);
    expect(minorToInput(1950, "USD")).toBe("19.5");
    expect(currencySymbol("EUR")).toBe("€");
  });
  it("has sensible country defaults", () => {
    expect(countryInfo("PK")).toMatchObject({ currency: "PKR", timezone: "Asia/Karachi", contact: "whatsapp", fridayBreak: true });
    expect(countryInfo("GB")).toMatchObject({ currency: "GBP", contact: "email", fridayBreak: false });
    expect(countryInfo("IS")).toMatchObject({ currency: "USD", timezone: null });
    expect(countryInfo("XX")).toBeNull();
    expect(guessCountry("Europe/London", "en-US")).toBe("GB");
    expect(guessCountry("Pacific/Fiji", "en-FJ")).toBe("FJ");
  });
});

describe("provider amounts", () => {
  it("converts stored minor units to Stripe's unit_amount", () => {
    expect(stripeAmount(2500, "USD")).toBe(2500);
    expect(stripeAmount(1500, "JPY")).toBe(1500);
    expect(stripeAmount(5000, "ISK")).toBe(500000); // zero-decimal, sent with two decimals
    expect(stripeAmount(12345, "KWD")).toBe(12350); // three decimals, last one 0
    expect(stripeAmount(250000, "PKR")).toBe(250000);
  });
  it("formats PayPal values", () => {
    expect(paypalValue(2500, "USD")).toBe("25.00");
    expect(paypalValue(2599, "eur")).toBe("25.99");
    expect(paypalValue(1500, "JPY")).toBe("1500");
    expect(paypalValue(150000, "HUF")).toBe("1500");
  });
});
