import "server-only";
import type { ShellRow } from "@/lib/email-shell";
import { after } from "next/server";
import { and, asc, count, desc, eq, gt, gte, ilike, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import type { Tx } from "@/db/create";
import {
  activityEvents, bookings, businesses, clients, invoiceNumbers, invoices, services, users,
  type BillTo, type BookedTax, type Booking, type Business, type Invoice, type Service, type TaxSettings,
} from "@/db/schema";
import { effectiveBusiness } from "@/lib/access";
import { bookingTotal } from "@/lib/booking-price";
import { cleanBillTo, clientMayInvoice, clientMayRedo, FIRST_NUMBER, invoiceable, invoiceLines, invoiceState, labelAfter, paidOf, periodDays, usedAhead, type InvoiceForm } from "@/lib/invoices";
import { randomToken } from "@/lib/password";
import { bookingTax, taxText } from "@/lib/tax";
import { addDaysToKey, dateKeyInZone } from "@/lib/time";
import { recordEventSafe } from "./activity";
import { getBookingById, getBookingByToken } from "./bookings";
import { clientLayout, sendMail } from "./email";
import { emailWords } from "./email-language";
import { canInviteGuests } from "./guest-access";
import { clientUrl } from "./messages";

/**
 * Invoices for bookings (Pro). The owner makes one from a booking, the client takes theirs on their booking page, or
 * it's made and emailed by itself once a booking is paid in full. An invoice stays as it was made; a wrong one is
 * cancelled and replaced. `business.invoicing` is null on Free, so nothing new is made there, but old ones can be read.
 */

/** Emails with an invoice a business can send in a day, and for one invoice in all. */
const SENT_PER_DAY = 200;
const SENT_PER_INVOICE = 10;
/** Bookings whose invoice went missing that the daily job makes good in one go. */
const MISSED_PER_RUN = 200;
const DAY = 86_400_000;

type Actor = { type: "user" | "client" | "worker"; id?: string };
type Result = { ok: string } | { error: string };

const NOT_FOUND = { error: "This invoice wasn’t found." };
const owned = (businessId: string, id: string) => and(eq(invoices.id, id), eq(invoices.businessId, businessId));
export const invoiceUrl = (business: Business, invoice: Pick<Invoice, "token">) => clientUrl(business, `/i/${invoice.token}`);

const record = (invoice: Invoice, key: string, actor: Actor, metadata: Record<string, string | number | boolean | null> = {}) =>
  recordEventSafe({
    key: `invoice.${key}`, category: "billing", businessId: invoice.businessId, actor, target: { type: "invoice", id: invoice.id },
    channel: actor.type === "worker" ? "job" : "web", result: "ok",
    metadata: { number: invoice.label, currency: invoice.currency, total_minor: invoice.totalMinor, ...metadata },
  });

/* ---------- Settings ---------- */

export async function nextNumber(businessId: string): Promise<string> {
  const row = await db.query.invoiceNumbers.findFirst({ where: eq(invoiceNumbers.businessId, businessId) });
  return row?.next ?? FIRST_NUMBER;
}

/** The counter, held until the transaction ends: nobody else gets a number meanwhile. */
async function lockNumber(tx: Tx, businessId: string): Promise<string> {
  await tx.insert(invoiceNumbers).values({ businessId, next: FIRST_NUMBER }).onConflictDoNothing();
  const [row] = await tx.select().from(invoiceNumbers).where(eq(invoiceNumbers.businessId, businessId)).for("update");
  return row.next;
}

/** `was`: the next number when the form was opened. Left alone, it stays wherever the counter is by now. */
export async function saveInvoicing(business: Business, userId: string, form: InvoiceForm, was: string | null, now = new Date()): Promise<Result> {
  const first = !business.invoicing;
  const wrong = await db.transaction(async (tx) => {
    if (form.next !== was || first) {
      await lockNumber(tx, business.id);
      const used = await tx.select({ label: invoices.label }).from(invoices).where(eq(invoices.businessId, business.id));
      const top = usedAhead(form.next, used.map((u) => u.label));
      if (top) return `You’ve already used ${top}. Your next number can be ${labelAfter(top)} or higher.`;
      await tx.update(invoiceNumbers).set({ next: form.next }).where(eq(invoiceNumbers.businessId, business.id));
    }
    const autoSince = form.auto ? (business.invoicing?.autoSince ?? now.toISOString()) : null;
    await tx.update(businesses).set({ invoicing: { ...form.settings, autoSince } }).where(eq(businesses.id, business.id));
  });
  if (wrong) return { error: wrong };
  if (first) {
    await recordEventSafe({ key: "invoices.set_up", category: "billing", businessId: business.id, actor: { type: "user", id: userId }, channel: "web", result: "ok" });
  }
  return { ok: first ? "Your invoices are set up. Press “Invoice” on a booking to make the first one." : "Saved." };
}

export async function saveTaxSettings(business: Business, userId: string, tax: TaxSettings | null): Promise<void> {
  await db.update(businesses).set({ tax }).where(eq(businesses.id, business.id));
  await recordEventSafe({
    key: tax ? "tax.changed" : "tax.removed", category: "billing", businessId: business.id, actor: { type: "user", id: userId }, channel: "web", result: "ok",
    metadata: tax ? { included: tax.included, rates: tax.lines.map((l) => l.rate / 1000).join(" + ") } : {},
  });
}

/* ---------- Making them ---------- */

/** The booking, locked, with what an invoice needs. The booking comes first and the counter last, always. */
async function lockBooking(tx: Tx, business: Business, bookingId: string) {
  const [booking] = await tx.select().from(bookings).where(and(eq(bookings.id, bookingId), eq(bookings.businessId, business.id))).for("update");
  const service = booking && (await tx.query.services.findFirst({ where: eq(services.id, booking.serviceId) }));
  const client = booking && (await tx.query.clients.findFirst({ where: eq(clients.id, booking.clientId), columns: { name: true } }));
  return service && client ? { booking, service, client, total: booking.packageRootId ? 0 : bookingTotal(booking, service) } : null;
}

async function addInvoice(
  tx: Tx,
  business: Business,
  { booking, service, total }: { booking: Booking; service: Service; total: number },
  { buyer, note, tax }: { buyer: BillTo; note: string | null; tax: BookedTax | null },
  now: Date,
): Promise<Invoice> {
  const { name, details, taxNumber, taxTitle, days } = business.invoicing!;
  const issuedOn = dateKeyInZone(now, business.timezone);
  const visitOn = dateKeyInZone(booking.startAt, business.timezone);
  const paid = paidOf({ totalMinor: total }, booking) >= total;
  const label = await lockNumber(tx, business.id);
  await tx.update(invoiceNumbers).set({ next: labelAfter(label) }).where(eq(invoiceNumbers.businessId, business.id));
  const [invoice] = await tx
    .insert(invoices)
    .values({
      businessId: business.id, bookingId: booking.id, label, token: randomToken(24), currency: business.currency,
      seller: { name, details, taxNumber, taxTitle }, buyer, note, tax, issuedOn, visitOn,
      lines: invoiceLines(booking, service, total, tax, visitOn, business.timezone, emailWords(business, booking.language)),
      taxMinor: tax?.lines.reduce((sum, l) => sum + l.minor, 0) ?? 0,
      totalMinor: total,
      dueOn: paid || days === null ? null : addDaysToKey(issuedOn, days),
      createdAt: now,
    })
    .returning();
  return invoice;
}

export type Wishes = {
  /** Who it's for; else what the booking says, or the client's name. */
  billTo?: BillTo;
  /** Instead of the note in the settings. */
  note?: string | null;
  /** No tax on it, for a booking from before the tax was set up. */
  noTax?: boolean;
};

/** A booking's invoice: the one it has, or a new one. */
export async function makeInvoice(business: Business, actor: Actor, bookingId: string, wishes: Wishes = {}, now = new Date()): Promise<{ invoice: Invoice; made: boolean } | { error: string }> {
  const settings = business.invoicing;
  if (!settings) return { error: "Set up your invoices first, under Settings." };
  const done = await db.transaction(async (tx) => {
    const found = await lockBooking(tx, business, bookingId);
    if (!found) return { error: "This booking wasn’t found." };
    const live = await tx.query.invoices.findFirst({ where: and(eq(invoices.bookingId, bookingId), isNull(invoices.voidedAt)) });
    if (live) return { invoice: live, made: false };
    const { booking, service, client, total } = found;
    if (!invoiceable(booking, total)) return { error: "There’s nothing to invoice for this booking." };
    if (wishes.billTo) await tx.update(bookings).set({ billTo: wishes.billTo }).where(eq(bookings.id, bookingId));
    const invoice = await addInvoice(tx, business, found, {
      buyer: wishes.billTo ?? booking.billTo ?? { name: client.name, details: "" },
      note: wishes.note === undefined ? settings.note : wishes.note,
      tax: wishes.noTax && !booking.tax ? null : bookingTax(booking, total, business, service),
    }, now);
    return { invoice, made: true };
  });
  if ("error" in done) return { error: done.error! };
  if (done.made) await record(done.invoice, "made", actor);
  return done;
}

/** Cancels an invoice and makes a new one for the same booking, with other details and the next number. */
export async function replaceInvoice(business: Business, actor: Actor, id: string, { billTo, note }: { billTo: BillTo; note: string | null }, now = new Date()): Promise<{ invoice: Invoice } | { error: string }> {
  if (!business.invoicing) return { error: "Making invoices comes with Pro." };
  const done = await db.transaction(async (tx) => {
    const old = await tx.query.invoices.findFirst({ where: owned(business.id, id), columns: { bookingId: true } });
    const found = old?.bookingId ? await lockBooking(tx, business, old.bookingId) : null;
    if (!found) return NOT_FOUND;
    if (!invoiceable(found.booking, found.total)) return { error: "Its booking was cancelled, so there’s nothing to invoice." };
    const [gone] = await tx.update(invoices).set({ voidedAt: now }).where(and(owned(business.id, id), isNull(invoices.voidedAt))).returning();
    if (!gone) return { error: "This invoice is cancelled already." };
    await tx.update(bookings).set({ billTo }).where(eq(bookings.id, found.booking.id));
    return { gone, invoice: await addInvoice(tx, business, found, { buyer: billTo, note, tax: gone.tax }, now) };
  });
  if ("error" in done) return { error: done.error! };
  await record(done.gone, "voided", actor, { replaced_by: done.invoice.label });
  await record(done.invoice, "made", actor);
  return { invoice: done.invoice };
}

/** Its number stays used, and its page says that it's cancelled. */
export async function voidInvoice(business: Business, userId: string, id: string, now = new Date()): Promise<void> {
  const [invoice] = await db.update(invoices).set({ voidedAt: now }).where(and(owned(business.id, id), isNull(invoices.voidedAt))).returning();
  if (invoice) await record(invoice, "voided", { type: "user", id: userId });
}

/* ---------- On the client's booking page ---------- */

export const liveInvoice = (bookingId: string) =>
  db.query.invoices.findFirst({ where: and(eq(invoices.bookingId, bookingId), isNull(invoices.voidedAt)) });

/** The client says who the invoice is for. Once they may have it, they get it too. */
export async function invoiceForClient(token: string, raw: { name: unknown; details: unknown }, now = new Date()): Promise<Result> {
  const data = await getBookingByToken(token);
  if (!data || data.booking.status === "cancelled") return { error: "This booking wasn’t found." };
  const { business, booking, service } = data;
  const ask = { error: `Please ask ${business.name} about your invoice.` };
  if (!business.invoicing?.clients) return ask;
  const billTo = cleanBillTo(raw);
  if ("error" in billTo) return billTo;
  const actor: Actor = { type: "client", id: booking.clientId };
  const live = await liveInvoice(booking.id);
  if (live) {
    if (!clientMayRedo(business.invoicing, live, now)) return ask;
    if (!billTo.details) return { error: "Enter your address or tax number." };
    const done = await replaceInvoice(business, actor, live.id, { billTo, note: live.note }, now);
    return "error" in done ? ask : { ok: `Here’s your new invoice, ${done.invoice.label}.` };
  }
  const total = booking.packageRootId ? 0 : bookingTotal(booking, service);
  if (clientMayInvoice(business.invoicing, booking, total, now)) {
    const done = await makeInvoice(business, actor, booking.id, { billTo }, now);
    return "error" in done ? ask : { ok: `Here’s your invoice, ${done.invoice.label}.` };
  }
  // Said once, it goes for every visit booked together.
  await db
    .update(bookings)
    .set({ billTo })
    .where(and(eq(bookings.clientId, booking.clientId), booking.seriesId ? eq(bookings.seriesId, booking.seriesId) : eq(bookings.id, booking.id)));
  return { ok: "Saved. We’ll put this on your invoice." };
}

/* ---------- By itself, once it's paid ---------- */

/** A booking was paid for: it gets its invoice and the client an email, where the business wants that. Once: not again after it was cancelled. */
export async function invoiceWhenPaid(bookingId: string, now = new Date()): Promise<boolean> {
  const data = await getBookingById(bookingId);
  if (!data?.business.invoicing?.autoSince || data.business.suspendedAt) return false;
  const { business, booking, service, client } = data;
  if (booking.paymentStatus !== "paid" || !invoiceable(booking, booking.packageRootId ? 0 : bookingTotal(booking, service))) return false;
  if (await db.query.invoices.findFirst({ where: eq(invoices.bookingId, bookingId), columns: { id: true } })) return false;
  const done = await makeInvoice(business, { type: "worker", id: "invoices" }, bookingId, {}, now);
  if ("error" in done || !done.made) return false;
  if (client.email) await emailInvoice(business, { type: "worker", id: "invoices" }, done.invoice.id, client.email, now);
  return true;
}

/** The same, once the visitor has their answer. A failure is only logged: the daily job makes good what's missing. */
export const invoiceLater = (bookingId: string) =>
  after(async () => {
    try {
      await invoiceWhenPaid(bookingId);
    } catch (err) {
      console.error("[invoices] making one failed", bookingId, err);
    }
  });

/** The daily job: bookings made since this was turned on, and paid, that have no invoice yet. */
export async function runInvoices(now = new Date()): Promise<{ made: number }> {
  const waiting = await db
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .where(
      and(
        eq(bookings.paymentStatus, "paid"), eq(bookings.status, "confirmed"), ne(bookings.source, "imported"), isNull(bookings.packageRootId),
        isNull(businesses.suspendedAt), or(ne(businesses.plan, "free"), gt(businesses.trialEndsAt, now)),
        sql`${bookings.createdAt} >= (${businesses.invoicing}->>'autoSince')::timestamptz`,
        sql`not exists (select 1 from invoices i where i.booking_id = ${bookings.id})`,
      ),
    )
    .orderBy(asc(bookings.createdAt))
    .limit(MISSED_PER_RUN);
  let made = 0;
  for (const { id } of waiting) {
    try {
      if (await invoiceWhenPaid(id, now)) made++;
    } catch (err) {
      console.error("[invoices] making a missed one failed", id, err);
    }
  }
  return { made };
}

/* ---------- Email ---------- */

/** Invoices go out from pages that have had real visitors, and not too many a day: fake ones are a common trick. */
async function mayEmail(business: Business, now: Date): Promise<string | null> {
  if (!(await canInviteGuests(db, business.id, now)))
    return "You can email invoices once your page is a day old and its first online appointment has taken place. Until then, copy the invoice’s link instead.";
  const sent = await db.$count(
    activityEvents,
    and(eq(activityEvents.businessId, business.id), eq(activityEvents.key, "invoice.emailed"), gte(activityEvents.occurredAt, new Date(now.getTime() - DAY))),
  );
  return sent < SENT_PER_DAY ? null : `You’ve emailed ${SENT_PER_DAY} invoices today. Please copy the invoice’s link instead, or go on tomorrow.`;
}

export async function emailInvoice(business: Business, actor: Actor, id: string, to: string, now = new Date()): Promise<Result> {
  const no = await mayEmail(business, now);
  if (no) return { error: no };
  const [invoice] = await db
    .update(invoices)
    .set({ emailedAt: now, emails: sql`${invoices.emails} + 1` })
    .where(and(owned(business.id, id), isNull(invoices.voidedAt), lt(invoices.emails, SENT_PER_INVOICE)))
    .returning();
  if (!invoice) {
    const old = await db.query.invoices.findFirst({ where: owned(business.id, id), columns: { voidedAt: true } });
    return !old ? NOT_FOUND : { error: old.voidedAt ? "This invoice is cancelled." : `This invoice has been emailed ${SENT_PER_INVOICE} times. Please copy its link instead.` };
  }
  await record(invoice, "emailed", actor);
  try {
    await sendInvoice(business, invoice, to);
  } catch (err) {
    console.error("[invoices] email failed", id, err);
    return { error: "We couldn’t send the email. Please check the address and try again." };
  }
  return { ok: `Sent to ${to}.` };
}

async function sendInvoice(business: Business, invoice: Invoice, to: string) {
  const [booking, owner] = await Promise.all([
    invoice.bookingId ? db.query.bookings.findFirst({ where: eq(bookings.id, invoice.bookingId) }) : undefined,
    db.query.users.findFirst({ where: eq(users.id, business.ownerId), columns: { email: true } }),
  ]);
  const t = emailWords(business, booking?.language);
  const money = (minor: number) => t.money(minor, invoice.currency);
  const paid = paidOf(invoice, booking ?? null);
  const left = invoice.totalMinor - paid;
  const tax = taxText(invoice.tax, invoice.currency, 1, t);
  const total = money(invoice.totalMinor);
  const rows: ShellRow[] = [
    [t("Invoice"), invoice.label],
    [t("For"), invoice.lines[0].text],
    [t("Visit"), t.day(invoice.visitOn)],
    [t("Total"), tax ? t("{amount}, including {tax}", { amount: total, tax }) : total],
  ];
  if (paid && left) rows.push([t("Paid"), money(paid)]);
  if (left) rows.push([t("To pay"), money(left)]);
  if (left && invoice.dueOn) rows.push([t("Please pay by"), t.day(invoice.dueOn)]);
  const name = { name: business.name };
  // No free text from the business or the client in here, only on the page.
  const { html, text } = clientLayout(business, {
    t,
    badge: left ? { label: t("Invoice"), tone: "info" } : { label: t("Paid"), tone: "good" },
    heading: left ? t("Your invoice from {name}", name) : t("Thank you! Here’s your invoice"),
    rows,
    button: { label: left ? t("See the invoice and how to pay") : t("See the invoice"), url: invoiceUrl(business, invoice) },
    note: t("You can print it there, or save it as a PDF."),
    footer: t("You’re getting this because {name} made this invoice for you.", name),
  });
  await sendMail({ businessId: business.id, toClient: true, to, replyTo: owner?.email, subject: t("Invoice {number} from {name}", { number: invoice.label, ...name }), html, text });
}

/* ---------- Reading ---------- */

/** The invoice behind a private link, /i/<token>. */
export async function invoiceByToken(token: string): Promise<{ invoice: Invoice; business: Business; booking: Booking | null } | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const invoice = await db.query.invoices.findFirst({ where: eq(invoices.token, token) });
  if (!invoice) return null;
  const [business, booking] = await Promise.all([
    db.query.businesses.findFirst({ where: eq(businesses.id, invoice.businessId) }),
    invoice.bookingId ? db.query.bookings.findFirst({ where: eq(bookings.id, invoice.bookingId) }) : undefined,
  ]);
  return business && !business.suspendedAt ? { invoice, business: effectiveBusiness(business), booking: booking ?? null } : null;
}

/** What's been paid of an invoice, as `paidOf` counts it. */
const paidSql = sql`case when ${bookings.paymentStatus} = 'paid' then ${invoices.totalMinor} else least(${invoices.totalMinor}, coalesce(${bookings.amountPaidMinor}, 0)) end`;
export const INVOICE_VIEWS = ["all", "open", "paid", "cancelled"] as const;
export type InvoiceView = (typeof INVOICE_VIEWS)[number];
export type InvoiceFilter = { q?: string; view?: InvoiceView; period?: string };

function matching(business: Business, { q = "", view = "all", period = "" }: InvoiceFilter, today: string) {
  const days = periodDays(period, today);
  const words = q.trim().slice(0, 80);
  const like = `%${words.replace(/[%_\\]/g, "\\$&")}%`;
  const live = isNull(invoices.voidedAt);
  return {
    /** The period and the search, for the sums. */
    base: and(
      eq(invoices.businessId, business.id),
      days ? and(gte(invoices.issuedOn, days.from), lte(invoices.issuedOn, days.to)) : undefined,
      words ? or(ilike(invoices.label, like), ilike(sql`${invoices.buyer}->>'name'`, like), ilike(clients.name, like), ilike(clients.email, like)) : undefined,
    ),
    view:
      view === "open" ? and(live, ne(bookings.status, "cancelled"), sql`${paidSql} < ${invoices.totalMinor}`)
      : view === "paid" ? and(live, sql`${paidSql} >= ${invoices.totalMinor}`)
      : view === "cancelled" ? isNotNull(invoices.voidedAt)
      : undefined,
  };
}

const found = () =>
  db
    .select({
      invoice: invoices,
      booking: { id: bookings.id, code: bookings.code, status: bookings.status, paymentStatus: bookings.paymentStatus, amountPaidMinor: bookings.amountPaidMinor, startAt: bookings.startAt },
      client: { name: clients.name, email: clients.email, phone: clients.phone },
    })
    .from(invoices)
    .leftJoin(bookings, eq(bookings.id, invoices.bookingId))
    .leftJoin(clients, eq(clients.id, bookings.clientId))
    .$dynamic();

export const SHOWN = 100;

/** The owner's page: the newest invoices that match, and what they come to. Cancelled ones aren't in the sums. */
export async function invoicesFor(business: Business, filter: InvoiceFilter, now = new Date()) {
  const today = dateKeyInZone(now, business.timezone);
  const where = matching(business, filter, today);
  const [rows, sums] = await Promise.all([
    found().where(and(where.base, where.view)).orderBy(desc(invoices.issuedOn), desc(invoices.createdAt)).limit(SHOWN),
    db
      .select({
        currency: invoices.currency,
        invoices: count(),
        total: sql<number>`sum(${invoices.totalMinor})`.mapWith(Number),
        tax: sql<number>`sum(${invoices.taxMinor})`.mapWith(Number),
        open: sql<number>`coalesce(sum(${invoices.totalMinor} - (${paidSql})) filter (where ${bookings.status} <> 'cancelled'), 0)`.mapWith(Number),
      })
      .from(invoices)
      .leftJoin(bookings, eq(bookings.id, invoices.bookingId))
      .leftJoin(clients, eq(clients.id, bookings.clientId))
      .where(and(where.base, isNull(invoices.voidedAt)))
      .groupBy(invoices.currency),
  ]);
  return { rows: rows.map((r) => ({ ...r, paid: paidOf(r.invoice, r.booking), state: invoiceState(r.invoice, r.booking, today) })), sums, today };
}

/** All of them, oldest number first, for the CSV file. */
export async function invoicesForExport(business: Business, filter: InvoiceFilter, now = new Date()) {
  const today = dateKeyInZone(now, business.timezone);
  const where = matching(business, filter, today);
  const rows = await found().where(and(where.base, where.view)).orderBy(asc(invoices.createdAt), asc(invoices.label));
  return rows.map((r) => ({ ...r, paid: paidOf(r.invoice, r.booking), state: invoiceState(r.invoice, r.booking, today) }));
}

/** Has this business ever made one? Its page stays open to it then, whatever its plan. */
export const hasInvoices = async (businessId: string) =>
  !!(await db.query.invoices.findFirst({ where: eq(invoices.businessId, businessId), columns: { id: true } }));

/** For the owner's export. Private links stay out of it, like the links to bookings. */
export async function invoiceRows(businessId: string) {
  const rows = await db
    .select({ i: invoices, code: bookings.code })
    .from(invoices)
    .leftJoin(bookings, eq(bookings.id, invoices.bookingId))
    .where(eq(invoices.businessId, businessId))
    .orderBy(asc(invoices.createdAt));
  return rows.map(({ i, code }) => ({
    number: i.label, booking: code, issuedOn: i.issuedOn, visitOn: i.visitOn, dueOn: i.dueOn, seller: i.seller, buyer: i.buyer, lines: i.lines,
    currency: i.currency, totalMinor: i.totalMinor, taxMinor: i.taxMinor, tax: i.tax, note: i.note, emailedAt: i.emailedAt, cancelledAt: i.voidedAt, createdAt: i.createdAt,
  }));
}
