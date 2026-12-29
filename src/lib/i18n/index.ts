import { hostLabel } from "../hosts";
import { currencyDigits, formatMoney } from "../money";
import { formatDate, formatDateKey, formatDay, formatLongDate, formatMonth, formatTime, lengthLabel } from "../time";

/**
 * The languages of the pages and emails a business's clients see. The English sentence is the key, so the code reads
 * as before: t("Pick a service"). Anything a language doesn't have shows in English. `npm test` fails when one of the
 * sentences used in the code is missing from a language (src/lib/i18n/i18n.test.ts finds them).
 *
 * The languages of the WhatsApp messages are another list (languageEnum in the schema).
 */

export const LANGS = ["en", "es", "fr", "de", "pt", "it", "ar", "ur"] as const;
export type Lang = (typeof LANGS)[number];

/** Each in its own words, as people look for it. */
export const LANG_NAMES: Record<Lang, string> = {
  en: "English", es: "Español", fr: "Français", de: "Deutsch", pt: "Português", it: "Italiano", ar: "العربية", ur: "اردو",
};
/** For the owner, whose dashboard is in English. */
export const LANG_ENGLISH: Record<Lang, string> = {
  en: "English", es: "Spanish", fr: "French", de: "German", pt: "Portuguese", it: "Italian", ar: "Arabic", ur: "Urdu",
};

export const isLang = (v: unknown): v is Lang => LANGS.includes(v as Lang);
export const langDir = (lang: Lang) => (lang === "ar" || lang === "ur" ? "rtl" : "ltr");

/** How dates and numbers are written. Digits stay 0 to 9 everywhere: they're also in codes, phone numbers and forms. */
export const LOCALES: Record<Lang, string> = {
  en: "en-GB", es: "es", fr: "fr", de: "de", pt: "pt", it: "it", ar: "ar-u-nu-latn-ca-gregory", ur: "ur-u-nu-latn-ca-gregory",
};

type Vars = Record<string, string | number>;
/** A sentence, or one for each of the language's plural forms, under "{n} visit|{n} visits". */
export type Messages = Record<string, string | Partial<Record<Intl.LDMLPluralRule, string>>>;

/**
 * For right-to-left text: a name in Latin letters, "£50" or a phone number keeps its own order there. Without this the
 * letters around it turn "£50" into "50£".
 */
const isolate = (part: string) =>
  /^[\u2066\u2068]|^\d+$/.test(part) ? part : /\p{Script=Arabic}/u.test(part) ? (/[A-Za-z]/.test(part) ? `\u2068${part}\u2069` : part) : /[A-Za-z0-9]/.test(part) ? `\u2066${part}\u2069` : part;
/** The same without those marks, for email subjects and calendars: some apps show them as boxes. */
export const plainOrder = (text: string) => text.replace(/[\u2066\u2068\u2069]/g, "");
const fill = (text: string, vars?: Vars, rtl = false) =>
  vars ? text.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? (rtl ? isolate(String(vars[name])) : String(vars[name])) : all)) : text;

export interface T {
  /** t("Hello {name}", { name }) */
  (text: string, vars?: Vars): string;
  lang: Lang;
  dir: "ltr" | "rtl";
  /** An amount with its sign, a code or a phone number in its own order. In right-to-left text it would flip. */
  keep(text: string): string;
  /** Between a date and a time: ", ", or "، " in Arabic letters. */
  comma: string;
  /** t.n(3, "{n} visit", "{n} visits") */
  n(count: number, one: string, many: string, vars?: Vars): string;
  /** With parts that aren't plain text: [ "We'll email ", <b/>, " soon" ]. */
  parts<P>(text: string, vars: Record<string, P>): (string | P)[];
  /** "Tue, 15 Dec" */
  date(instant: Date, timeZone: string): string;
  /** "Tue, 15 Dec" for a date key. */
  dateKey(key: string): string;
  /** "15 December 2027" for a date key. */
  day(key: string): string;
  /** "Wednesday, January 13, 2027" */
  longDate(instant: Date, timeZone: string): string;
  /** "December 2026" */
  month(instant: Date, timeZone: string): string;
  /** "Friday, January 8" for a date key. */
  weekday(key: string): string;
  /** "December 2026" for "2026-12". */
  monthKey(month: string): string;
  /** "December" for "2026-12". */
  monthName(month: string): string;
  /** "Mon" to "Sun". */
  weekdays: string[];
  /** Do people here read 3 PM rather than 15:00? */
  hour12: boolean;
  /** "3:00 PM", or "15:00" where that's how it's written. */
  time(instant: Date, timeZone: string, hour12?: boolean): string;
  /** "1 h 15 min" */
  duration(minutes: number): string;
  money(minor: number, currency: string, exact?: boolean): string;
  /** "Ana, Ben and Cy" */
  list(names: string[]): string;
  /** A message the server made in English, with names and numbers in it already: finds the sentence it came from. */
  known(message: string): string;
}

const HOUR12: Lang[] = ["en", "ar", "ur"];
type Formats = Omit<T, "lang" | "dir" | "comma" | "keep" | "n" | "parts" | "known" | keyof CallableFunction>;
/** Any Monday, and the days after it. */
const WEEK = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i, 12)));

/** Dates, times and amounts. English is written the way the rest of CalBuz does. */
function formats(lang: Lang, t: T): Formats {
  const locale = lang === "en" ? "en-US" : LOCALES[lang];
  const write = (options: Intl.DateTimeFormatOptions) => (instant: Date, timeZone: string) => new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(instant);
  const noon = (key: string) => new Date(`${key}T12:00:00Z`);
  const [weekday, monthYear, monthName, short] = [write({ weekday: "long", month: "long", day: "numeric" }), write({ month: "long", year: "numeric" }), write({ month: "long" }), write({ weekday: "short" })];
  const shared = {
    weekday: (key: string) => weekday(noon(key), "UTC"),
    monthKey: (month: string) => monthYear(noon(`${month}-01`), "UTC"),
    monthName: (month: string) => monthName(noon(`${month}-01`), "UTC"),
    weekdays: WEEK.map((d) => short(d, "UTC")),
    hour12: HOUR12.includes(lang),
  };
  if (lang === "en")
    return { ...shared, date: formatDate, dateKey: formatDateKey, day: formatDay, longDate: formatLongDate, month: formatMonth, time: formatTime, duration: lengthLabel, money: formatMoney, list: hostLabel };
  const date = write({ weekday: "short", day: "numeric", month: "short" });
  const day = write({ day: "numeric", month: "long", year: "numeric" });
  return {
    ...shared,
    date,
    dateKey: (key: string) => date(noon(key), "UTC"),
    day: (key: string) => day(noon(key), "UTC"),
    longDate: write({ weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    month: monthYear,
    time: (instant: Date, timeZone: string, hour12 = shared.hour12) =>
      t.keep(new Intl.DateTimeFormat(locale, { hour: hour12 ? "numeric" : "2-digit", minute: "2-digit", hour12, timeZone }).format(instant)),
    duration: (minutes: number) => {
      const [h, m] = [Math.floor(minutes / 60), minutes % 60];
      return !h ? t("{n} min", { n: m }) : m ? `${t.n(h, "{n} hr", "{n} hr")} ${t("{n} min", { n: m })}` : t.n(h, "{n} hour", "{n} hours");
    },
    // An amount is read from left to right in Arabic and Urdu too.
    money: (minor: number, currency: string, exact = false) => {
      if (langDir(lang) === "rtl" || currency === "PKR") return t.keep(formatMoney(minor, currency, exact));
      const digits = currencyDigits(currency);
      const major = minor / 10 ** digits;
      return new Intl.NumberFormat(locale, {
        style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: exact ? digits : Number.isInteger(major) ? 0 : Math.min(digits, 2), maximumFractionDigits: digits,
      }).format(major);
    },
    list: (names: string[]) => new Intl.ListFormat(locale, { type: "conjunction" }).format(names),
  };
}

export function translator(lang: Lang, messages: Messages): T {
  const find = (key: string) => messages[key];
  const plurals = new Intl.PluralRules(lang);
  const rtl = langDir(lang) === "rtl";
  const t = ((text, vars) => {
    const own = find(text);
    return typeof own === "string" ? fill(own, vars, rtl) : fill(text, vars);
  }) as T;
  t.lang = lang;
  t.dir = langDir(lang);
  t.keep = (text) => (rtl ? isolate(text) : text);
  t.comma = rtl ? "، " : ", ";
  t.n = (count, one, many, vars) => {
    const own = find(`${one}|${many}`);
    const text = typeof own === "object" ? (own[plurals.select(count)] ?? own.other) : undefined;
    return fill(text ?? (count === 1 ? one : many), { n: count, ...vars }, rtl);
  };
  t.parts = <P,>(text: string, vars: Record<string, P>) => {
    const own = find(text);
    const kept = (part: P) => (rtl && typeof part === "string" ? (isolate(part) as P) : part);
    return (typeof own === "string" ? own : text)
      .split(/(\{\w+\})/)
      .map((p) => (/^\{\w+\}$/.test(p) && p.slice(1, -1) in vars ? kept(vars[p.slice(1, -1)]) : p))
      .filter((p) => p !== "");
  };
  t.known = (message) => (lang === "en" ? message : (messages[message] as string | undefined) ?? fromServer(t, messages, message) ?? message);
  return Object.assign(t, formats(lang, t));
}

const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** What the {parts} of a sentence are in this text. Null when it's another sentence. */
function read(template: string, text: string): Vars | null {
  const names: string[] = [];
  const pattern = template.split(/\{(\w+)\}/).map((p, i) => (i % 2 ? (names.push(p), "(.+?)") : literal(p))).join("");
  const found = names.length ? text.match(new RegExp(`^${pattern}$`, "s")) : null;
  return found && Object.fromEntries(names.map((n, i) => [n, found[i + 1]]));
}

function fromServer(t: T, messages: Messages, message: string): string | null {
  // "Please ask {name}." also fits what a longer sentence ends with, so the longest goes first.
  for (const key of Object.keys(messages).sort((a, b) => b.length - a.length)) {
    if (key.includes("|")) {
      const [one, many] = key.split("|");
      const vars = read(many, message) ?? read(one, message);
      if (vars && /^\d+$/.test(String(vars.n))) return t.n(Number(vars.n), one, many, vars);
      continue;
    }
    const vars = read(key, message);
    // The parts can be phrases too: "24 hours", "5 January 2027".
    if (vars && key.replace(/\{\w+\}/g, "").trim().length > 5) return t(key, Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, phrase(t, messages, String(v))])));
  }
  return null;
}

function phrase(t: T, messages: Messages, text: string): string {
  if (typeof messages[text] === "string") return messages[text];
  const day = text.match(/^\d{1,2} [A-Z][a-z]+ \d{4}$/) && new Date(`${text} 12:00 UTC`);
  if (day && !Number.isNaN(day.getTime())) return t.day(day.toISOString().slice(0, 10));
  for (const key of Object.keys(messages)) {
    const [one, many] = key.split("|");
    const vars = many && (read(many, text) ?? read(one, text));
    if (vars && /^\d+$/.test(String(vars.n))) return t.n(Number(vars.n), one, many);
  }
  return text;
}

/** English, for the owner's own pages and as a default. */
export const en = translator("en", {});

/** Marks a sentence that's translated later, where the client's language is known: t(result.error). */
export const msg = (text: string) => text;
