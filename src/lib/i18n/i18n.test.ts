import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

import { LANGS, plainOrder, translator, type Lang, type Messages } from ".";
import { wantedKeys } from "./keys";
import { SERVER_TEXTS } from "./server-texts";
import { browserLanguage, languagesOf, offeredLanguage, pageWords } from "@/server/page-language";

const others = LANGS.filter((l) => l !== "en");
const load = (part: string, lang: Lang): Messages => JSON.parse(readFileSync(`src/lib/i18n/${part}/${lang}.json`, "utf8"));
const partsOf = (s: string) => [...new Set(s.match(/\{\w+\}|\[\w+\]/g) ?? [])].sort().join(" ");
const wanted = wantedKeys();
const serverTexts = Object.values(SERVER_TEXTS).flat();

describe("dictionaries", () => {
  const need = { pages: [...new Set([...wanted.pages.map((k) => k.key), ...serverTexts])], emails: [...new Set(wanted.emails.map((k) => k.key))] };

  it("finds the sentences in the code", () => {
    expect(need.pages.length).toBeGreaterThan(500);
    expect(need.emails.length).toBeGreaterThan(100);
  });

  for (const lang of others)
    for (const part of ["pages", "emails"] as const)
      it(`${lang} has every sentence of the ${part}, with the same parts`, () => {
        const words = load(part, lang);
        expect(need[part].filter((k) => !(k in words))).toEqual([]);
        const rules = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
        for (const [key, value] of Object.entries(words)) {
          if (typeof value === "string") {
            expect(value.trim(), key).not.toBe("");
            expect(partsOf(value), key).toBe(partsOf(key));
            // Spaces at the ends hold sentences apart that are put together on the page.
            expect([/^\s/.test(value), /\s$/.test(value)], key).toEqual([/^\s/.test(key), /\s$/.test(key)]);
          } else {
            expect(value.other, key).toBeTruthy();
            expect(partsOf(value.other!), key).toBe(partsOf(key.split("|")[1]));
            expect(Object.keys(value).every((form) => rules.includes(form as Intl.LDMLPluralRule)), key).toBe(true);
          }
        }
      });

  it("keeps nothing the code no longer says", () => {
    const all = new Set([...need.pages, ...need.emails]);
    expect(Object.keys({ ...load("pages", "es"), ...load("emails", "es") }).filter((k) => !all.has(k))).toEqual([]);
  });

  it("lists what the server answers as the code has it", () => {
    const gone: string[] = [];
    for (const [file, list] of Object.entries(SERVER_TEXTS)) {
      const code = readFileSync(file, "utf8").replace(/\$\{[^{}]*\}/g, "\0");
      for (const text of list) if (!text.split(/\{\w+\}/).every((piece) => piece.length < 4 || code.includes(piece.trim()))) gone.push(`${file}: ${text}`);
    }
    expect(gone).toEqual([]);
  });
});

describe("translator", () => {
  const es = pageWords("es");
  const ar = pageWords("ar");

  it("uses the plural forms of the language", () => {
    expect(es.n(1, "{n} visit · weekly", "{n} visits · weekly")).toBe("1 visita · semanal");
    expect(new Set([1, 2, 3, 11, 100].map((n) => ar.n(n, "{n} day", "{n} days"))).size).toBe(5);
    expect(ar.n(3, "{n} day", "{n} days")).toBe("3 أيام");
  });

  it("shows English for what a language lacks", () => {
    expect(translator("es", {})("Hello {name}", { name: "Ana" })).toBe("Hello Ana");
  });

  it("writes dates, times and money the local way, with the digits 0 to 9", () => {
    const at = new Date("2027-01-05T15:00:00Z");
    expect(es.time(at, "UTC")).toBe("15:00");
    expect(es.day("2027-01-05")).toBe("5 de enero de 2027");
    expect(pageWords("de").money(1250, "EUR").replace(/\s/g, " ")).toBe("12,50 €");
    for (const t of [ar, pageWords("ur")]) expect(t.longDate(at, "UTC") + t.time(at, "UTC")).not.toMatch(/[\u0660-\u0669\u06f0-\u06f9]/);
    expect(pageWords("en").money(5000, "GBP")).toBe("£50");
  });

  it("keeps names and amounts in order in right-to-left text, but not in subjects", () => {
    expect(ar.money(2000, "GBP")).toBe("\u2066£20\u2069");
    expect(plainOrder(ar.money(2000, "GBP"))).toBe("£20");
    expect(ar("Visit {name}", { name: "Casa Azul" })).toContain("\u2066Casa Azul\u2069");
    expect(ar("Visit {name}", { name: "صالون" })).not.toMatch(/[\u2066\u2068]/);
    expect(ar.keep(`−${ar.money(2000, "GBP")}`)).toMatch(/^\u2066−/);
    expect(es.money(2000, "GBP") + es("Visit {name}", { name: "Casa Azul" })).not.toMatch(/[\u2066\u2068]/);
  });

  it("finds what the server said in English", () => {
    expect(es.known("Please choose a time.")).not.toBe("Please choose a time.");
    const contact = es.known("This booking can’t be cancelled online. Please contact Salon Uno.");
    expect(contact).toContain("Salon Uno");
    expect(contact).not.toContain("Please");
    expect(es.known("Bookings are open until 5 January 2027. Please choose an earlier day.")).toContain("5 de enero de 2027");
    expect(es.known("Something of the owner’s own.")).toBe("Something of the owner’s own.");
    expect(pageWords("en").known("Please choose a time.")).toBe("Please choose a time.");
  });
});

describe("which language", () => {
  it("offers English until the owner chooses, and never one that doesn't exist", () => {
    expect(languagesOf({ pageLanguages: null })).toEqual(["en"]);
    expect(languagesOf({ pageLanguages: ["es", "xx", "es", "ar"] })).toEqual(["es", "ar"]);
    expect(offeredLanguage({ pageLanguages: ["es", "ar"] }, "ar")).toBe("ar");
    expect(offeredLanguage({ pageLanguages: ["es", "ar"] }, "fr")).toBe("es");
  });

  it("reads the browser's wishes", () => {
    expect(browserLanguage("es-MX,es;q=0.9,en;q=0.8", ["en", "es"])).toBe("es");
    expect(browserLanguage("fr;q=0.3, en;q=0.8", ["fr", "en"])).toBe("en");
    expect(browserLanguage("nl,*;q=0.5", ["en", "es"])).toBeUndefined();
    expect(browserLanguage("es;q=0,en", ["es"])).toBeUndefined();
    expect(browserLanguage(null, ["en"])).toBeUndefined();
  });
});
