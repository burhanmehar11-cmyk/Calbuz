import type { Booking, Business, CommissionRate, CommissionTerms, Service } from "@/db/schema";
import { bookingTotal } from "./booking-price";
import { periodDays } from "./invoices";
import { formatMoney, MAX_MONEY, parseMoneyToMinor } from "./money";
import { bookingTax, rateLabel, readRate } from "./tax";
import { addDaysToKey, dateKeyInZone, diffDays, isDateKey, weekdayOfKey } from "./time";

/**
 * What team members earn from their visits (Team): a part of the price without tax, or an amount for each visit. A new
 * rate counts from a day on, so what people earned before it never changes.
 */

/** 100%, in thousandths of a percent. */
const WHOLE = 100_000;

export type DatedTerms = { fromDay: string; terms: CommissionTerms };

/** What counts on a day; null when nothing had started yet. */
export const termsOn = (history: DatedTerms[], day: string): CommissionTerms | null =>
  history.reduce<DatedTerms | null>((best, h) => (h.fromDay <= day && (!best || h.fromDay > best.fromDay) ? h : best), null)?.terms ?? null;

export const rateFor = (terms: CommissionTerms, serviceId: string): CommissionRate => terms.services.find((s) => s.id === serviceId)?.rate ?? terms.rate;

/** `share`: this person's part of the price without tax. */
export const earned = (rate: CommissionRate, share: number): number =>
  rate.kind === "percent" ? Math.round((share * rate.value) / WHOLE) : rate.kind === "fixed" ? rate.value : 0;

export function sameTerms(a: CommissionTerms, b: CommissionTerms): boolean {
  const flat = (t: CommissionTerms) => [t.rate, ...[...t.services].sort((x, y) => x.id.localeCompare(y.id)).flatMap((s) => [s.id, s.rate])]
    .map((x) => (typeof x === "string" ? x : `${x.kind} ${x.value}`)).join("|");
  return flat(a) === flat(b);
}

/* ---------- What a visit is worth ---------- */

type Priced = Pick<Booking, "totalMinor" | "packageSize" | "discountedTotal" | "amountDueMinor" | "tax" | "paymentStatus">;

/**
 * Its price without tax: after discounts, with its extras. A session of a package is worth its part of the package.
 * `root` is the booking that paid for that. `owing`: something is still to pay.
 */
export function visitWorth(b: Priced, root: Priced | null, service: Pick<Service, "priceMinor" | "taxFree">, business: Pick<Business, "tax">) {
  const paying = root ?? b;
  const total = bookingTotal(paying, service);
  const tax = (bookingTax(paying, total, business, service)?.lines ?? []).reduce((sum, l) => sum + l.minor, 0);
  return { net: (total - tax) / (paying.packageSize || 1), owing: ["due", "deposit_paid", "pay_at_visit"].includes(paying.paymentStatus) };
}

/** One booking that took place. */
export interface DoneVisit {
  code: number;
  startAt: Date;
  serviceId: string;
  service: string;
  client: string;
  /** Everyone from the team who did it. */
  people: string[];
  net: number;
}

/** What one visit earns one person. Everyone in a class came to the same visit. */
export interface CommissionLine {
  startAt: Date;
  day: string;
  service: string;
  clients: string[];
  codes: number[];
  /** How many people did it together. They share its price equally. */
  together: number;
  share: number;
  /** Null: they had no rate on that day. */
  rate: CommissionRate | null;
  commission: number;
}

/** For each person, in the order of the visits. */
export function commissionLines(visits: DoneVisit[], rates: Map<string, DatedTerms[]>, timezone: string): Map<string, CommissionLine[]> {
  const people = new Map<string, Map<string, CommissionLine>>();
  for (const v of visits) {
    for (const id of v.people) {
      const own = people.get(id) ?? new Map<string, CommissionLine>();
      people.set(id, own);
      const key = `${v.serviceId} ${v.startAt.getTime()}`;
      const day = dateKeyInZone(v.startAt, timezone);
      const terms = termsOn(rates.get(id) ?? [], day);
      const line = own.get(key) ?? {
        startAt: v.startAt, day, service: v.service, clients: [], codes: [], together: v.people.length, share: 0, rate: terms && rateFor(terms, v.serviceId), commission: 0,
      };
      line.clients.push(v.client);
      line.codes.push(v.code);
      line.share += v.net / v.people.length;
      line.commission = line.rate ? earned(line.rate, line.share) : 0;
      own.set(key, line);
    }
  }
  return new Map([...people].map(([id, lines]) => [id, [...lines.values()].map((l) => ({ ...l, share: Math.round(l.share) }))]));
}

/* ---------- Which days ---------- */

/** The periods people are paid for. Weeks start on Monday. */
export function payPeriods(today: string): { label: string; from: string; to: string }[] {
  const monday = addDaysToKey(today, -((weekdayOfKey(today) + 6) % 7));
  return [
    { label: "This week", from: monday, to: addDaysToKey(monday, 6) },
    { label: "Last week", from: addDaysToKey(monday, -7), to: addDaysToKey(monday, -1) },
    { label: "This month", ...periodDays("month", today)! },
    { label: "Last month", ...periodDays("last-month", today)! },
  ];
}

/** The most days in one report. */
export const MAX_REPORT_DAYS = 366;

/** The days asked for, up to a year of them; this month when they make no sense. */
export function reportDays(raw: { from?: unknown; to?: unknown }, today: string): { from: string; to: string } {
  const { from, to } = raw;
  if (!isDateKey(from) || !isDateKey(to) || from > to) return periodDays("month", today)!;
  return { from, to: diffDays(from, to) >= MAX_REPORT_DAYS ? addDaysToKey(from, MAX_REPORT_DAYS - 1) : to };
}

/* ---------- In words ---------- */

/** "40%", "£10 a visit", "nothing". */
export const rateText = (rate: CommissionRate, currency: string): string =>
  rate.kind === "percent" ? rateLabel(rate.value) : rate.kind === "fixed" ? `${formatMoney(rate.value, currency)} a visit` : "nothing";

/** "40%, Massage £10 a visit". `names`: the services there still are. */
export const termsText = (terms: CommissionTerms, names: Map<string, string>, currency: string): string =>
  [
    terms.rate.kind === "none" ? "No commission" : rateText(terms.rate, currency),
    ...terms.services.filter((s) => names.has(s.id)).map((s) => `${names.get(s.id)} ${rateText(s.rate, currency)}`),
  ].join(", ");

/* ---------- The owner's form ---------- */

function readOne(kind: unknown, typed: string, currency: string, what: string): CommissionRate | { error: string } {
  if (kind === "none") return { kind, value: 0 };
  if (kind === "percent") {
    const value = readRate(typed);
    return value ? { kind, value } : { error: typed ? `“${typed}” isn’t a percentage. Enter a number up to 100, like 40.` : `Enter the percentage ${what}, like 40.` };
  }
  if (kind !== "fixed") return { error: "Please choose how the commission works." };
  const value = parseMoneyToMinor(typed, currency);
  if (!typed || !value) return { error: typed ? `“${typed}” isn’t an amount. Enter a number, like 10.` : `Enter the amount ${what}, like 10.` };
  return value <= MAX_MONEY ? { kind, value } : { error: "That amount is too high." };
}

/** How far ahead a new rate can start. */
const MAX_DAYS_AHEAD = 366;

/** Fields: `kind` and `value`; `service`, `serviceKind` and `serviceValue`, several times; and `fromDay`. */
export function readTerms(fd: FormData, services: { id: string; name: string }[], currency: string, today: string): DatedTerms | { error: string } {
  const list = (name: string) => fd.getAll(name).map((v) => String(v).trim());
  const rate = readOne(fd.get("kind"), String(fd.get("value") ?? "").trim(), currency, "they earn");
  if ("error" in rate) return rate;
  const [ids, kinds, values] = [list("service"), list("serviceKind"), list("serviceValue")];
  const own: CommissionTerms["services"] = [];
  for (const [i, id] of ids.entries()) {
    const service = services.find((s) => s.id === id);
    if (!service) {
      if (!id && !values[i]) continue;
      return { error: "Choose a service for each rate." };
    }
    if (own.some((s) => s.id === id)) return { error: `“${service.name}” is there twice.` };
    const special = readOne(kinds[i], values[i] ?? "", currency, `for ${service.name}`);
    if ("error" in special) return special;
    own.push({ id, rate: special });
  }
  const fromDay = fd.get("fromDay");
  if (!isDateKey(fromDay) || fromDay < "2000-01-01") return { error: "Choose the day this counts from." };
  if (diffDays(today, fromDay) > MAX_DAYS_AHEAD) return { error: "Choose a day in the next year." };
  return { fromDay, terms: { rate, services: own } };
}
