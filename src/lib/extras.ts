import type { BookedExtra, Business, Service, ServiceExtra } from "@/db/schema";
import { hasPro } from "./access";
import { MAX_MONEY, minorToInput, parseMoneyToMinor } from "./money";
import { en, type T } from "./i18n";

/**
 * Extras (add-ons, Pro): what a client can add to a service when they book, each with its own price and time.
 * The owner's editor, the booking form, the desk form and the server share these rules. A booking keeps its extras
 * as they were that day, so changing the service later doesn't rewrite it.
 */

export const MAX_EXTRAS = 12;
export const MAX_QUANTITY = 20;
export const MAX_EXTRA_MINUTES = 240;
export const MAX_EXTRA_NAME = 60;
export const MAX_EXTRA_NOTE = 120;

/** One extra as the editor holds it: what's typed in each box. */
export interface ExtraInput {
  id: string;
  name: string;
  note: string;
  price: string;
  minutes: string;
  max: string;
}

export const newExtra = (): ExtraInput => ({
  id: Math.random().toString(36).slice(2, 10).padEnd(8, "0"),
  name: "",
  note: "",
  price: "",
  minutes: "",
  max: "1",
});

export const extraInputs = (extras: ServiceExtra[], currency: string): ExtraInput[] =>
  extras.map((x) => ({ id: x.id, name: x.name, note: x.note, price: minorToInput(x.priceMinor, currency), minutes: x.minutes ? String(x.minutes) : "", max: String(x.max) }));

const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
/** A whole number in the box, `empty` when it's blank, null when it's neither. */
const whole = (v: string, empty: number, min: number, max: number) => {
  if (!v) return empty;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

/** Checks extras from the editor; empty ones are dropped. Returns what to save, or what to tell the owner. */
export function cleanExtras(raw: unknown, currency: string, kind: Service["kind"] = "one_on_one"): ServiceExtra[] | string {
  const wrong = "Please check the extras.";
  if (!Array.isArray(raw) || raw.length > MAX_EXTRAS) return wrong;
  const out: ServiceExtra[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const x = (item ?? {}) as Partial<Record<keyof ExtraInput, unknown>>;
    if (typeof x.id !== "string" || !/^[a-z0-9]{4,16}$/.test(x.id) || seen.has(x.id)) return wrong;
    seen.add(x.id);
    const name = line(x.name, MAX_EXTRA_NAME);
    if (!name) {
      if (text(x.price) || text(x.minutes) || text(x.note)) return "Give each extra a name.";
      continue;
    }
    if (out.some((o) => o.name.toLowerCase() === name.toLowerCase())) return `Two extras are called “${name}”. Give each its own name.`;
    const priceMinor = parseMoneyToMinor(text(x.price), currency);
    if (priceMinor === null || priceMinor > MAX_MONEY) return `Enter the price of “${name}” as a number, like 10 or 25.`;
    const minutes = kind === "group" ? 0 : whole(text(x.minutes), 0, 0, MAX_EXTRA_MINUTES);
    if (minutes === null) return `The time for “${name}” must be whole minutes, up to ${MAX_EXTRA_MINUTES}.`;
    const max = whole(text(x.max), 1, 1, MAX_QUANTITY);
    if (max === null) return `The most of “${name}” in one booking must be from 1 to ${MAX_QUANTITY}.`;
    out.push({ id: x.id, name, note: line(x.note, MAX_EXTRA_NOTE), priceMinor, minutes, max });
  }
  return out;
}

/** What clients can add to this service now. */
export function extrasOf(service: Pick<Service, "extras" | "kind">, business: Pick<Business, "plan" | "trialEndsAt">): ServiceExtra[] {
  if (!hasPro(business) || service.kind === "package") return [];
  // A class takes the time it takes.
  return service.kind === "group" ? service.extras.map((x) => ({ ...x, minutes: 0 })) : service.extras;
}

/** How many of each extra someone chose, by the extra's id. */
export type Chosen = Record<string, number>;

/** A choice as forms and links carry it: "id:2,other:1". */
export const extrasParam = (chosen: Chosen) =>
  Object.entries(chosen)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => `${id}:${n}`)
    .join(",");

/** The chosen extras at today's name, price and time. Null when one isn't offered, or not that many of it. */
export function pickExtras(offered: ServiceExtra[], raw: string | null | undefined): BookedExtra[] | null {
  if (!raw) return [];
  if (raw.length > 400) return null;
  const chosen = new Map<string, number>();
  for (const part of raw.split(",")) {
    const [, id, n] = part.match(/^([a-z0-9]{4,16}):(\d{1,2})$/) ?? [];
    const extra = offered.find((x) => x.id === id);
    const quantity = Number(n);
    if (!extra || chosen.has(id) || quantity < 1 || quantity > extra.max) return null;
    chosen.set(id, quantity);
  }
  return offered.flatMap(({ id, name, priceMinor, minutes }) => (chosen.has(id) ? [{ id, name, priceMinor, minutes, quantity: chosen.get(id)! }] : []));
}

export const extrasPrice = (list: Pick<BookedExtra, "priceMinor" | "quantity">[]) => list.reduce((sum, x) => sum + x.priceMinor * x.quantity, 0);
export const extrasMinutes = (list: Pick<BookedExtra, "minutes" | "quantity">[]) => list.reduce((sum, x) => sum + x.minutes * x.quantity, 0);

export const extraName = (x: Pick<BookedExtra, "name" | "quantity">) => (x.quantity > 1 ? `${x.name} × ${x.quantity}` : x.name);
/** "Treatment × 2, Blow-dry". */
export const extrasText = (list: Pick<BookedExtra, "name" | "quantity">[]) => list.map(extraName).join(", ");

/** "+$10 · 15 min", "Free". */
export const extraCost = (x: Pick<ServiceExtra, "priceMinor" | "minutes">, currency: string, t: T = en) =>
  [x.priceMinor ? t.keep(`+${t.money(x.priceMinor, currency)}`) : t("Free"), x.minutes ? t("{n} min", { n: x.minutes }) : null].filter(Boolean).join(" · ");
