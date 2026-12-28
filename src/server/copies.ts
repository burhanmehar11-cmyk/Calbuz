import "server-only";
import { and, asc, eq, gte, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import type { DbLike } from "@/db/create";
import { activityEvents, bookingCopies, bookingEmailSends, businesses, services, staff, type BookingCopy, type Business } from "@/db/schema";
import { effectiveBusiness, hasPro } from "@/lib/access";
import { ASKS_PER_DAY, ASKS_WHEN_NEW, MAX_COPIES, mayAskAgain, scopeLabel, wantsCopy, type CopyScope } from "@/lib/booking-copies";
import type { ShellInput } from "@/lib/email-shell";
import { formatMoney } from "@/lib/money";
import { randomToken } from "@/lib/password";
import { recordEvent, recordEventSafe } from "./activity";
import { getBookingById, recordBookingEvent, type BookingWithRelations } from "./bookings";
import { claimSend, clientLayout, mailTransportName, ownerRows, ownerSubject, sendMail } from "./email";
import { canInviteGuests } from "./guest-access";
import { clientUrl } from "./messages";
import { getClaim } from "./payments/manual";

/**
 * Colleagues who get a copy of the owner's booking emails (Pro). Copies carry clients' details, so nothing is sent
 * until the colleague has said yes from their own inbox: a mistyped address never gets any. Each copy has a link to
 * stop, and once someone has stopped, only they can start again.
 */

type Owner = { id: string; email: string };
type Result = { ok: string } | { error: string };

const pageOf = (business: Parameters<typeof clientUrl>[0], token: string) => clientUrl(business, `/c/${token}`);
const named = (businessId: string) => and(eq(bookingCopies.businessId, businessId), eq(bookingCopies.hidden, false));

/** What the owner's list shows. The private links stay on the server: only the colleague may answer. */
export const copiesFor = (businessId: string) =>
  db
    .select({
      id: bookingCopies.id, email: bookingCopies.email, serviceIds: bookingCopies.serviceIds, staffIds: bookingCopies.staffIds,
      status: bookingCopies.status, askedAt: bookingCopies.askedAt, asks: bookingCopies.asks,
    })
    .from(bookingCopies)
    .where(named(businessId))
    .orderBy(asc(bookingCopies.createdAt));

/** The names a scope is put into words with. */
export const scopeNames = async (businessId: string) => {
  const [own, people] = await Promise.all([
    db.select({ id: services.id, name: services.name }).from(services).where(eq(services.businessId, businessId)).orderBy(asc(services.sortOrder), asc(services.name)),
    db.select({ id: staff.id, name: staff.name }).from(staff).where(and(eq(staff.businessId, businessId), eq(staff.active, true))).orderBy(asc(staff.sortOrder), asc(staff.name)),
  ]);
  return { services: own, staff: people };
};

/* ---------- Asking ---------- */

/** One more email to someone who hasn't said yes to anything: limited, so that a page can't be used to send unwanted mail. */
async function mayAsk(tx: DbLike, businessId: string, now: Date): Promise<string | null> {
  const established = await canInviteGuests(tx, businessId, now);
  const asked = await tx.$count(
    activityEvents,
    and(
      eq(activityEvents.businessId, businessId),
      eq(activityEvents.key, "copies.asked"),
      established ? gte(activityEvents.occurredAt, new Date(now.getTime() - 86_400_000)) : undefined,
    ),
  );
  if (established) return asked < ASKS_PER_DAY ? null : `You’ve asked ${ASKS_PER_DAY} people today. Please add more tomorrow.`;
  return asked < ASKS_WHEN_NEW
    ? null
    : `A new page can ask ${ASKS_WHEN_NEW} people. You can add more when your page is a day old and its first online appointment has taken place.`;
}

const askedEvent = (business: Business, owner: Owner, copyId: string, asks: number) =>
  ({
    key: "copies.asked", category: "messaging", businessId: business.id, actor: { type: "user", id: owner.id },
    target: { type: "booking_copy", id: copyId }, channel: "web", result: "ok", metadata: { asks },
  }) as const;

async function sendAsk(business: Business, owner: Owner, copy: BookingCopy) {
  const { services: own, staff: people } = await scopeNames(business.id);
  const what = scopeLabel(copy, own, people);
  const { html, text } = clientLayout(business, {
    badge: { label: "Your answer, please", tone: "info" },
    heading: `Copies of booking emails from ${business.name}`,
    paragraphs: [
      `${business.name} would like you to get a copy of the emails it gets about bookings: new ones, changes, cancellations and payments.`,
      "Nothing is sent to you until you say yes.",
    ],
    rows: [["Bookings", what], ["Sent to", copy.email]],
    button: { label: "Say yes or no", url: pageOf(business, copy.token) },
    note: "You can stop the copies at any time. If you don’t know this business, ignore this email and nothing more will come.",
    footer: `You’re getting this because ${business.name} added your address.`,
  });
  await sendMail({ businessId: business.id, toClient: true, to: copy.email, replyTo: owner.email, subject: `Would you like copies of ${business.name}’s booking emails?`, html, text });
}

/** Adds a colleague and asks them by email. */
export async function addCopy(business: Business, owner: Owner, email: string, scope: CopyScope, now = new Date()): Promise<Result> {
  if (email === owner.email.toLowerCase()) return { error: "You get these emails already. Add someone else’s address." };
  const added = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"copies:" + business.id}))`);
    const theirs = await tx.query.bookingCopies.findFirst({ where: and(eq(bookingCopies.businessId, business.id), eq(bookingCopies.email, email)) });
    if (theirs?.status === "stopped") {
      if (theirs.hidden) await tx.update(bookingCopies).set({ hidden: false, ...scope }).where(eq(bookingCopies.id, theirs.id));
      return { error: `${email} said no to these emails, so we can’t ask again. They can turn them on themselves, with the link in the email they got.` };
    }
    if (theirs) return { error: `${email} is on your list already.` };
    if ((await tx.$count(bookingCopies, named(business.id))) >= MAX_COPIES) return { error: `You can add up to ${MAX_COPIES} people. Remove someone first.` };
    const no = await mayAsk(tx, business.id, now);
    if (no) return { error: no };
    const [row] = await tx.insert(bookingCopies).values({ businessId: business.id, email, ...scope, token: randomToken(24), askedAt: now }).returning();
    await recordEvent(askedEvent(business, owner, row.id, 1), tx);
    return { row };
  });
  if ("error" in added) return { error: added.error! };
  try {
    await sendAsk(business, owner, added.row);
  } catch (err) {
    console.error("[email] asking about copies failed", added.row.id, err);
    await db.delete(bookingCopies).where(eq(bookingCopies.id, added.row.id));
    return { error: "We couldn’t send the email. Check the address and try again." };
  }
  return { ok: `We’ve emailed ${email}. Copies start when they say yes.` };
}

/** Another email to someone who hasn't answered. */
export async function askAgain(business: Business, owner: Owner, id: string, now = new Date()): Promise<Result> {
  const asked = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"copies:" + business.id}))`);
    const row = await tx.query.bookingCopies.findFirst({ where: and(eq(bookingCopies.id, id), named(business.id)) });
    if (!row || !mayAskAgain(row, now)) return { error: "You can ask again a day after the last email, up to three times." };
    const no = await mayAsk(tx, business.id, now);
    if (no) return { error: no };
    const [copy] = await tx.update(bookingCopies).set({ asks: row.asks + 1, askedAt: now }).where(eq(bookingCopies.id, id)).returning();
    await recordEvent(askedEvent(business, owner, id, copy.asks), tx);
    return { copy };
  });
  if ("error" in asked) return { error: asked.error! };
  const { copy } = asked;
  try {
    await sendAsk(business, owner, copy);
  } catch (err) {
    console.error("[email] asking about copies failed", id, err);
    return { error: "We couldn’t send the email. Please try again tomorrow." };
  }
  return { ok: `We’ve emailed ${copy.email} again.` };
}

export async function setCopyScope(businessId: string, id: string, scope: CopyScope) {
  await db.update(bookingCopies).set(scope).where(and(eq(bookingCopies.id, id), named(businessId)));
}

/** Takes someone off the list. A "no" is remembered, so that they can't be asked again. */
export async function removeCopy(businessId: string, id: string) {
  const one = and(eq(bookingCopies.id, id), eq(bookingCopies.businessId, businessId));
  await db.update(bookingCopies).set({ hidden: true }).where(and(one, eq(bookingCopies.status, "stopped")));
  await db.delete(bookingCopies).where(and(one, eq(bookingCopies.hidden, false)));
}

/* ---------- The colleague's side ---------- */

export async function copyByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const copy = await db.query.bookingCopies.findFirst({ where: and(eq(bookingCopies.token, token), eq(bookingCopies.hidden, false)) });
  const business = copy && (await db.query.businesses.findFirst({ where: and(eq(businesses.id, copy.businessId), isNull(businesses.suspendedAt)) }));
  return business ? { copy, business: effectiveBusiness(business) } : null;
}

export async function answerCopy(token: string, yes: boolean) {
  const data = await copyByToken(token);
  const status = yes ? "on" : "stopped";
  if (!data || data.copy.status === status) return;
  await db.update(bookingCopies).set({ status }).where(eq(bookingCopies.id, data.copy.id));
  await recordEventSafe({
    key: yes ? "copies.accepted" : "copies.stopped", category: "messaging", businessId: data.business.id, actor: { type: "anonymous" },
    target: { type: "booking_copy", id: data.copy.id }, channel: "web", result: "ok", metadata: { was: data.copy.status },
  });
}

/* ---------- Sending ---------- */

type Said = Pick<ShellInput, "heading" | "rows" | "paragraphs"> & { subject: string; badge: NonNullable<ShellInput["badge"]> };

/** Sends each colleague their own copy, once. A copy that fails never holds up the others, or the owner's and client's emails. */
async function copyTo(data: BookingWithRelations, kind: string, say: () => Said) {
  const { booking, business, hosts } = data;
  // Walk-ins are at the desk already, and imported or past bookings are old news.
  if (!hasPro(business) || booking.source === "walk_in" || booking.source === "imported" || booking.endAt < new Date()) return;
  const all = await db.query.bookingCopies.findMany({ where: and(named(business.id), eq(bookingCopies.status, "on")) });
  const people = all.filter((c) => wantsCopy(c, { serviceId: booking.serviceId, staffIds: hosts.map((h) => h.id) }));
  if (!people.length) return;
  const { subject, ...mail } = say();
  const owner = await db.query.users.findFirst({ where: (u, { eq }) => eq(u.id, business.ownerId), columns: { email: true } });
  let sent = 0;
  let failed = 0;
  for (const { id, email: to, token } of people) {
    const claim = `copy:${kind}:${id}`;
    if (!(await claimSend(booking.id, [claim]))) continue;
    const url = pageOf(business, token);
    const { html, text } = clientLayout(business, {
      ...mail,
      note: `This is a copy for you, as ${business.name} asked. Replies go to ${business.name}, not to the client.`,
      noteLink: { label: "Stop these emails", url },
      footer: `You said yes to copies of ${business.name}’s booking emails.`,
    });
    try {
      await sendMail({
        businessId: business.id, toClient: true, to, replyTo: owner?.email, subject, html, text,
        unsubscribe: { url, post: clientUrl(business, `/api/copies/stop?t=${token}`) },
      });
      sent++;
    } catch (err) {
      failed++;
      console.error("[email] copy for a colleague failed", booking.id, err);
      await db.delete(bookingEmailSends).where(and(eq(bookingEmailSends.bookingId, booking.id), eq(bookingEmailSends.kind, claim)));
    }
  }
  if (sent || failed) {
    await recordBookingEvent(booking, "messaging.copy_email", { type: "worker", id: "mailer" }, { transport: mailTransportName(), kind: kind.split(":")[0], sent, failed }, failed ? "failed" : "ok");
  }
}

/** A booking was made, approved, moved or cancelled, whoever did it. */
export async function sendCopies(bookingId: string, change: "saved" | "moved" | "cancelled") {
  const data = await getBookingById(bookingId);
  if (!data || (data.booking.status === "cancelled") !== (change === "cancelled")) return;
  const name = data.client.name;
  const kind = change !== "saved" ? change : data.booking.status === "pending_approval" ? "request" : "booked";
  await copyTo(data, kind, () => {
    const rows = ownerRows(data, change);
    switch (kind) {
      case "moved":
        return { subject: ownerSubject(data, "Rescheduled"), badge: { label: "Rescheduled", tone: "info" }, heading: `${name} moved their booking`, rows };
      case "cancelled":
        return { subject: ownerSubject(data, "Cancelled"), badge: { label: "Cancelled", tone: "bad" }, heading: `Cancelled: ${name}`, rows };
      case "request":
        return {
          subject: ownerSubject(data, "Request"), badge: { label: "Waiting for approval", tone: "warn" }, heading: `New request: ${name}`, rows,
          paragraphs: [`${data.business.name} still has to say yes to this one.`],
        };
      default:
        return { subject: ownerSubject(data, "Booked"), badge: { label: "New booking", tone: "good" }, heading: `New booking: ${name}`, rows };
    }
  });
}

/** A client says they paid, and the owner is checking. */
export async function sendPaidCopies(claimId: string) {
  const claim = await getClaim(claimId);
  const data = claim && (await getBookingById(claim.bookingId));
  if (!data) return;
  const amount = formatMoney(claim.amountMinor, claim.currency);
  await copyTo(data, `paid:${claimId}`, () => {
    const rows = ownerRows(data, "saved", { answers: false });
    rows.splice(1, 0, ["Paid", `${amount} by ${claim.methodLabel}`], ...(claim.reference ? [["Reference", claim.reference] as [string, string]] : []));
    return {
      subject: `Payment to check: ${data.client.name}, ${amount}`,
      badge: { label: "Payment to check", tone: "warn" },
      heading: `${data.client.name} says they paid ${amount}`,
      paragraphs: [`${data.business.name} checks that the money arrived before it counts as paid.`],
      rows,
    };
  });
}

/** Copies come last and are best effort: whatever happens to them, the booking and its other emails stand. */
export async function copiesSafe(work: Promise<void>) {
  try {
    await work;
  } catch (err) {
    console.error("[email] copies failed", err);
  }
}
