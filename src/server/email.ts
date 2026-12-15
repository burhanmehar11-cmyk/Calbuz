import { hasPro } from "@/lib/access";
import { meetingLabel } from "@/lib/meetings";
import { hostLabel } from "@/lib/hosts";
import "server-only";
import { and, eq, gt, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import nodemailer, { type Transporter } from "nodemailer";
import { db } from "@/db";
import { bookingEmailSends, bookings, businesses, clients, users } from "@/db/schema";
import {
  DEFAULT_REMINDERS,
  dueReminder,
  FOLLOW_UP_CHOICES,
  FOLLOW_UP_KEY,
  followUpDue,
  REMINDER_CHOICES,
  reminderKey,
  renderEmail,
  type EmailReminder,
  type EmailVars,
} from "@/lib/email-reminders";
import { buildIcs } from "@/lib/ics";
import { isOpenPolicy, policyLines, policyOf } from "@/lib/booking-policy";
import { formatMoney } from "@/lib/money";
import { formatDate, formatTime } from "@/lib/time";
import { recordEventSafe } from "./activity";
import { getBookingById, recordBookingEvent, type BookingWithRelations } from "./bookings";
import { appUrl, manageUrl } from "./messages";
import { payOptions } from "./payments";
import { claimable, getClaim, listMethods } from "./payments/manual";

/**
 * Booking emails. Set SMTP_URL (smtp://user:pass@host:587 or smtps://…) to send;
 * without it, emails are printed to the server log so development needs no mail account.
 */

let transport: Transporter | null | undefined;
function getTransport(): Transporter | null {
  if (transport === undefined) transport = process.env.SMTP_URL ? nodemailer.createTransport(process.env.SMTP_URL) : null;
  return transport;
}

interface Mail {
  to: string;
  /** Defaults to MAIL_FROM (booking emails); CalBuz's own messages pass helloFrom(). */
  from?: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  ics?: { filename: string; content: string; method?: "PUBLISH" | "CANCEL" };
}

export async function sendMail(mail: Mail): Promise<void> {
  const from = mail.from ?? process.env.MAIL_FROM ?? "CalBuz <bookings@calbuz.com>";
  const t = getTransport();
  if (!t) {
    console.info(`[email] to=${mail.to} subject="${mail.subject}"\n${mail.text}`);
    return;
  }
  await t.sendMail({
    from,
    to: mail.to,
    replyTo: mail.replyTo,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
    attachments: mail.ics
      ? [{ filename: mail.ics.filename, content: mail.ics.content, contentType: "text/calendar; charset=utf-8" }]
      : undefined,
  });
}

export function bookingIcs(data: BookingWithRelations): string {
  const { booking, business, service, staff } = data;
  return buildIcs({
    uid: `${booking.id}@calbuz.com`,
    start: booking.startAt,
    end: booking.endAt,
    title: `${service.name}, ${business.name}`,
    description: [staff ? `With ${hostLabel(data.hosts.map((h) => h.name))}` : null, `Booking #${booking.code}`, `Change or cancel: ${manageUrl(booking)}`]
      .filter(Boolean)
      .join("\n"),
    location: booking.meetingUrl ?? business.address ?? service.locationDetail ?? undefined,
    url: manageUrl(booking),
    organizerName: business.name,
    sequence: booking.rescheduleCount,
  });
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A plain, readable email: heading, a few rows, one button. */
function layout(heading: string, rows: [string, string][], button: { label: string; url: string }, footer: string, intro?: string | null) {
  const html = `<!doctype html><html><body style="margin:0;background:#F6F7FC;font-family:'DM Sans',Arial,Helvetica,sans-serif;color:#0E0F17">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="max-width:520px;background:#fff;border:1px solid #DCDDE9;border-radius:24px" cellpadding="0" cellspacing="0">
<tr><td style="padding:24px 24px 8px"><h1 style="margin:0;font-size:20px">${esc(heading)}</h1></td></tr>
${intro ? `<tr><td style="padding:8px 24px;font-size:15px;line-height:1.5;white-space:pre-line">${esc(intro)}</td></tr>` : ""}
<tr><td style="padding:8px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${rows.map(([k, v]) => `<tr><td style="padding:6px 0;color:#56596D;font-size:14px;width:35%;vertical-align:top">${esc(k)}</td><td style="padding:6px 0;font-size:15px;font-weight:bold">${esc(v)}</td></tr>`).join("")}
</table></td></tr>
<tr><td style="padding:16px 24px 24px"><a href="${esc(button.url)}" style="display:inline-block;background:#3B35E1;color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:12px">${esc(button.label)}</a></td></tr>
</table>
<p style="color:#56596D;font-size:12px;margin:16px 0 0">${esc(footer)}</p>
</td></tr></table></body></html>`;
  const text = `${heading}\n\n${intro ? `${intro}\n\n` : ""}${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${button.label}: ${button.url}\n\n${footer}`;
  return { html, text };
}

/** The business's policy in a sentence or two, for client emails; null when there's nothing to say. */
function policyNote(business: BookingWithRelations["business"]): string | null {
  const rules = policyOf(business);
  const own = business.policyText?.trim();
  if (isOpenPolicy(rules)) return own ? own : null;
  return [policyLines(rules).join(" "), own].filter(Boolean).join(" ");
}

/**
 * A client cancelled from their booking page: the owner hears about it (with
 * the reason, if given) and the client gets a note that it's done.
 */
export async function sendClientCancelledEmails(bookingId: string): Promise<void> {
  const data = await getBookingById(bookingId);
  if (!data || data.booking.status !== "cancelled") return;
  const { booking, business, service, client } = data;
  const owner = await db.query.users.findFirst({ where: eq(users.id, business.ownerId) });
  const ownerTz = business.timezone;
  try {
    if (owner) {
      const rows = whenRows(data, ownerTz).filter(([k]) => !["Deposit due", "To pay", "Pay at visit"].includes(k));
      rows.unshift(["Client", [client.name, client.phone, client.email].filter(Boolean).join(" · ")]);
      if (booking.cancelReason) rows.push(["Reason", booking.cancelReason]);
      if (booking.amountPaidMinor > 0) rows.push(["Paid", formatMoney(booking.amountPaidMinor, business.currency)]);
      const { html, text } = layout(
        `${client.name} cancelled`,
        rows,
        { label: "Open in CalBuz", url: appUrl(`/app/bookings`) },
        booking.amountPaidMinor > 0 ? "They had paid: refund them under your own policy if it applies." : "The time is open again for others to book.",
      );
      await sendMail({ to: owner.email, replyTo: client.email ?? undefined, subject: `Cancelled: ${service.name}, ${formatDate(booking.startAt, ownerTz)} ${formatTime(booking.startAt, ownerTz)}`, html, text });
    }
    if (client.email) {
      const tz = booking.inviteeTimezone ?? business.timezone;
      const rows = whenRows(data, tz).filter(([k]) => ["Service", "When", "With", "Booking"].includes(k));
      const { html, text } = layout(
        `Your booking with ${business.name} is cancelled`,
        rows,
        { label: "Book another time", url: appUrl(`/${business.slug}`) },
        business.policyText?.trim() || "Thanks for letting us know.",
      );
      await sendMail({ to: client.email, replyTo: owner?.email, subject: `Cancelled: ${service.name} on ${formatDate(booking.startAt, tz)}`, html, text });
    }
    await recordBookingEvent(booking, "messaging.cancellation_email", { type: "worker", id: "mailer" }, { transport: mailTransportName(), to_client: !!client.email, to_owner: !!owner });
  } catch (err) {
    console.error("[email] cancellation email failed", bookingId, err);
    await recordBookingEvent(booking, "messaging.cancellation_email", { type: "worker", id: "mailer" }, { transport: mailTransportName() }, "failed", "send_failed");
  }
}

/** How the client can pay what they owe: checkout in CalBuz, the business's own methods, or neither. */
async function payWay(data: BookingWithRelations): Promise<"online" | "direct" | null> {
  if (!hasPro(data.business)) return null;
  if ((await payOptions(data.business, data.booking)).length) return "online";
  if (claimable(data.booking) && (await listMethods(data.business.id)).length) return "direct";
  return null;
}

function whenRows(data: BookingWithRelations, tz: string, pay: "online" | "direct" | null = null): [string, string][] {
  const { booking, business, service, staff } = data;
  const rows: [string, string][] = [
    ["Service", service.name],
    ["When", `${formatDate(booking.startAt, tz)}, ${formatTime(booking.startAt, tz)} (${tz.replace(/_/g, " ")})`],
  ];
  if (booking.packageSize) rows.push(["Package", `${booking.packageSize} sessions · one total payment`]);
  if (booking.packageRootId) rows.push(["Package", "Included in your paid package"]);
  if (staff) rows.push(["With", hostLabel(data.hosts.map((h) => h.name))]);
  if (booking.meetingUrl) rows.push([`Join on ${meetingLabel(booking.meetingProvider)}`, booking.meetingUrl]);
  else if (business.address) rows.push(["Where", business.address]);
  const outstanding = booking.amountDueMinor - booking.amountPaidMinor;
  const label = !booking.packageSize && !booking.discountedTotal && booking.amountDueMinor < service.priceMinor ? "Deposit due" : "To pay";
  if (booking.paymentStatus === "due" && outstanding > 0 && pay) {
    rows.push([
      label,
      `${formatMoney(outstanding, business.currency)}: ${pay === "online" ? "pay online from your booking page" : "see how to pay on your booking page"}`,
    ]);
  } else if (booking.paymentStatus === "due" && outstanding > 0) {
    rows.push([label, `${formatMoney(outstanding, business.currency)}${business.paymentInstructions ? `: ${business.paymentInstructions}` : ""}`]);
  } else if (booking.paymentStatus === "pay_at_visit" && outstanding > 0) {
    rows.push(["Pay at visit", formatMoney(outstanding, business.currency)]);
  }
  rows.push(["Booking", `#${booking.code}`]);
  return rows;
}

/**
 * The client's confirmation (with calendar file) and, for online bookings, a
 * note to the owner. Each goes once: the client email is claimed through
 * confirmation_email_at (cleared on approval, so an approved request gets its
 * "You're booked" email), the owner note through owner_notified_at. Safe to
 * call twice; the reminders job retries what didn't go out.
 */
export async function sendBookingEmails(bookingId: string): Promise<void> {
  const data = await getBookingById(bookingId);
  if (!data) return;
  const { booking, business, service, client } = data;
  const now = new Date();
  // Claim first so a parallel run (after() and the cron) can't send twice.
  const forClient =
    !booking.confirmationEmailAt &&
    (
      await db
        .update(bookings)
        .set({ confirmationEmailAt: now })
        .where(and(eq(bookings.id, booking.id), isNull(bookings.confirmationEmailAt)))
        .returning({ id: bookings.id })
    ).length > 0;
  // A client's move: the client gets a new confirmation and the owner hears about it.
  const moved = !!booking.rescheduledAt;
  const forOwner =
    (booking.source === "online" || moved) &&
    !booking.ownerNotifiedAt &&
    (
      await db
        .update(bookings)
        .set({ ownerNotifiedAt: now })
        .where(and(eq(bookings.id, booking.id), isNull(bookings.ownerNotifiedAt)))
        .returning({ id: bookings.id })
    ).length > 0;
  if (!forClient && !forOwner) return;

  const owner = await db.query.users.findFirst({ where: eq(users.id, business.ownerId) });
  const pending = booking.status === "pending_approval";
  // A desk booking entered after the visit (or a late retry) gets no confirmation.
  const toClient = forClient && !!client.email && booking.status !== "cancelled" && booking.endAt > now;
  let sentToClient = false;
  try {
    if (toClient) {
      const tz = booking.inviteeTimezone ?? business.timezone;
      const pay = await payWay(data);
      const rows = whenRows(data, tz, pay);
      if (booking.queueTicket && !pending) rows.splice(rows.length - 1, 0, ["Queue ticket", `#${booking.queueTicket}`]);
      const owed = formatMoney(booking.amountDueMinor - booking.amountPaidMinor, business.currency);
      if (moved && booking.previousStartAt) rows.splice(2, 0, ["Was", `${formatDate(booking.previousStartAt, tz)}, ${formatTime(booking.previousStartAt, tz)}`]);
      const policy = policyNote(business);
      const { html, text } = layout(
        moved ? `Your booking with ${business.name} has moved` : pending ? `Request sent to ${business.name}` : `You're booked with ${business.name}`,
        rows,
        {
          label:
            pay === "online"
              ? `Pay ${owed} online`
              : pay === "direct"
                ? `How to pay ${owed}`
                : booking.packageSize || booking.packageRootId ? "Manage package" : booking.queueTicket && !pending ? "Live queue, change or cancel" : "View, change or cancel",
          url: manageUrl(booking),
        },
        [
          pending
            ? `${business.name} will confirm your time. You'll get another email when they do.`
            : booking.packageSize && !moved
              ? "Save this private link. Once full payment is confirmed you can book your remaining sessions here."
              : booking.queueTicket
                ? "The calendar file is attached. On the day, open your booking page to see your live wait."
                : moved
                  ? "The updated calendar file is attached. See you then!"
                  : "The calendar file is attached. See you then!",
          policy,
        ]
          .filter(Boolean)
          .join(" "),
      );
      await sendMail({
        to: client.email!,
        replyTo: owner?.email,
        subject: moved
          ? `Rescheduled: ${service.name} on ${formatDate(booking.startAt, tz)}`
          : pending
            ? `Request: ${service.name} on ${formatDate(booking.startAt, tz)}`
            : `Confirmed: ${service.name} on ${formatDate(booking.startAt, tz)}`,
        html,
        text,
        ics: pending ? undefined : { filename: `booking-${booking.code}.ics`, content: bookingIcs(data) },
      });
      sentToClient = true;
    }
  } catch (err) {
    // Release the claim so the next cron run retries.
    await db.update(bookings).set({ confirmationEmailAt: null }).where(eq(bookings.id, booking.id));
    if (forOwner) await db.update(bookings).set({ ownerNotifiedAt: null }).where(eq(bookings.id, booking.id));
    await recordBookingEvent(booking, "messaging.confirmation_email", { type: "worker", id: "mailer" }, { transport: mailTransportName(), to_client: true }, "failed", "send_failed");
    throw err;
  }
  try {
    if (forOwner && owner) {
      const tz = business.timezone;
      const rows = whenRows(data, tz);
      rows.unshift(["Client", [client.name, client.phone, client.email].filter(Boolean).join(" · ")]);
      if (moved) {
        if (booking.previousStartAt) rows.splice(3, 0, ["Was", `${formatDate(booking.previousStartAt, tz)}, ${formatTime(booking.previousStartAt, tz)}`]);
        if (booking.rescheduleReason) rows.push(["Reason", booking.rescheduleReason]);
      } else {
        for (const [q, a] of Object.entries(booking.answers ?? {})) rows.push([q, a]);
      }
      const { html, text } = layout(
        moved ? `${client.name} moved their booking` : pending ? `New request: ${client.name}` : `New booking: ${client.name}`,
        rows,
        { label: pending ? "Approve or decline" : "Open in CalBuz", url: appUrl(`/app?date=${formatDateKeyIn(booking.startAt, tz)}`) },
        moved ? "Clients can change their time within your policy (Settings → Cancellations and changes)." : "You get this email for each online booking.",
      );
      const tag = moved ? "Rescheduled" : pending ? "Request" : "Booked";
      await sendMail({ to: owner.email, replyTo: client.email ?? undefined, subject: `${tag}: ${service.name}, ${formatDate(booking.startAt, tz)} ${formatTime(booking.startAt, tz)}`, html, text });
    }
  } catch (err) {
    await db.update(bookings).set({ ownerNotifiedAt: null }).where(eq(bookings.id, booking.id));
    await recordBookingEvent(booking, "messaging.confirmation_email", { type: "worker", id: "mailer" }, { transport: mailTransportName(), to_owner: true }, "failed", "send_failed");
    throw err;
  }
  await recordBookingEvent(booking, "messaging.confirmation_email", { type: "worker", id: "mailer" }, {
    transport: mailTransportName(),
    to_client: sentToClient,
    to_owner: forOwner && !!owner,
    kind: moved ? "rescheduled" : pending ? "request" : "confirmed",
  });
}

/** "smtp" when SMTP_URL is set; "log" when emails only go to the server log (not delivered). */
/** Tells the owner a client says they paid, so they check their account and confirm. */
export async function sendPaymentClaimEmail(claimId: string): Promise<void> {
  const claim = await getClaim(claimId);
  if (!claim) return;
  const data = await getBookingById(claim.bookingId);
  if (!data) return;
  const { booking, business, client } = data;
  const owner = await db.query.users.findFirst({ where: eq(users.id, business.ownerId) });
  if (!owner) return;
  const amount = formatMoney(claim.amountMinor, claim.currency);
  const rows = whenRows(data, business.timezone);
  rows.unshift(["Client", [client.name, client.phone].filter(Boolean).join(" · ")], ["Paid", `${amount} by ${claim.methodLabel}`]);
  if (claim.reference) rows.splice(2, 0, ["Reference", claim.reference]);
  if (claim.proofType) rows.splice(2, 0, ["Screenshot", "Attached to the booking in CalBuz"]);
  const { html, text } = layout(
    `${client.name} says they paid ${amount}`,
    rows,
    { label: "Check and confirm", url: appUrl("/app/bookings?view=payments") },
    "Check that the money is in your account before you confirm. CalBuz doesn't see or hold the payment.",
  );
  try {
    await sendMail({ to: owner.email, replyTo: client.email ?? undefined, subject: `Payment to check: ${client.name}, ${amount}`, html, text });
  } catch (err) {
    console.error("[email] payment claim failed", claimId, err);
    await recordBookingEvent(booking, "messaging.payment_claim_email", { type: "worker", id: "mailer" }, { transport: mailTransportName() }, "failed", "send_failed");
  }
}

export function mailTransportName(): "smtp" | "log" {
  return process.env.SMTP_URL ? "smtp" : "log";
}

function formatDateKeyIn(instant: Date, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
}

function emailVars(data: BookingWithRelations, tz: string): EmailVars {
  return {
    name: data.client.name,
    service: data.service.name,
    business: data.business.name,
    date: formatDate(data.booking.startAt, tz),
    time: formatTime(data.booking.startAt, tz),
    staff: data.hosts.length ? hostLabel(data.hosts.map((h) => h.name)) : data.business.name,
    link: manageUrl(data.booking),
  };
}

/** Marks automatic emails as done; returns false if another run got there first. */
async function claimSend(bookingId: string, kinds: string[]): Promise<boolean> {
  if (!kinds.length) return true;
  const rows = await db
    .insert(bookingEmailSends)
    .values(kinds.map((kind) => ({ bookingId, kind })))
    .onConflictDoNothing()
    .returning({ kind: bookingEmailSends.kind });
  return rows.length === kinds.length;
}

/** The reminders a business gets: all of them with their wording on Pro, the first with CalBuz's wording on Free. */
function activeReminders(business: BookingWithRelations["business"]): EmailReminder[] {
  const list = business.emailReminders ?? DEFAULT_REMINDERS;
  if (hasPro(business)) return list;
  return list.slice(0, 1).map((r) => ({ minutesBefore: r.minutesBefore }));
}

/** Email reminders before confirmed bookings, at the times each business chose. */
async function sendReminderEmails(now: Date): Promise<number> {
  const horizon = new Date(now.getTime() + Math.max(...REMINDER_CHOICES) * 60_000);
  const due = await db
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .where(
      and(
        eq(bookings.status, "confirmed"),
        isNotNull(clients.email),
        gt(bookings.startAt, now),
        lte(bookings.startAt, horizon),
        lt(bookings.createdAt, new Date(now.getTime() - 60 * 60 * 1000)),
        sql`exists (
          select 1 from jsonb_array_elements(${businesses.emailReminders}) r
          where ${bookings.startAt} - make_interval(mins => (r->>'minutesBefore')::int) <= ${now.toISOString()}::timestamptz
            and not exists (
              select 1 from ${bookingEmailSends} s
              where s.booking_id = ${bookings.id} and s.kind = 'reminder:' || (r->>'minutesBefore')
            )
        )`,
      ),
    )
    .limit(200);

  let sent = 0;
  for (const { id } of due) {
    const data = await getBookingById(id);
    if (!data?.client.email) continue;
    const done = new Set(
      (await db.select({ kind: bookingEmailSends.kind }).from(bookingEmailSends).where(eq(bookingEmailSends.bookingId, id))).map((r) => r.kind),
    );
    const active = activeReminders(data.business);
    const { send, skip } = dueReminder(active, data.booking, done, now);
    // Reminders that are due but won't go out (skipped, or beyond the plan) are marked done so they're never sent late.
    const stored = data.business.emailReminders ?? DEFAULT_REMINDERS;
    const passed = stored.filter(
      (r) => !active.some((a) => a.minutesBefore === r.minutesBefore) && data.booking.startAt.getTime() - r.minutesBefore * 60_000 <= now.getTime(),
    );
    const skipKeys = [...skip, ...passed].map((r) => reminderKey(r.minutesBefore)).filter((k) => !done.has(k));
    if (skipKeys.length) await claimSend(id, skipKeys);
    if (!send || !(await claimSend(id, [reminderKey(send.minutesBefore)]))) continue;

    const tz = data.booking.inviteeTimezone ?? data.business.timezone;
    const vars = emailVars(data, tz);
    const { html, text } = layout(
      `Reminder: ${data.service.name} with ${data.business.name}`,
      whenRows(data, tz, await payWay(data)),
      { label: "View, change or cancel", url: manageUrl(data.booking) },
      "Can't make it? Please cancel or change your time so someone else can book it.",
      send.message ? renderEmail(send.message, vars) : null,
    );
    try {
      await sendMail({
        to: data.client.email,
        subject: send.subject
          ? renderEmail(send.subject, vars)
          : `Reminder: ${data.service.name}, ${formatDate(data.booking.startAt, tz)} ${formatTime(data.booking.startAt, tz)}`,
        html,
        text,
      });
      sent++;
      await db.update(bookings).set({ reminderEmailAt: new Date() }).where(eq(bookings.id, id));
      await recordBookingEvent(data.booking, "messaging.reminder_email", { type: "worker", id: "reminders" }, { transport: mailTransportName(), minutesBefore: send.minutesBefore });
    } catch (err) {
      await db.delete(bookingEmailSends).where(and(eq(bookingEmailSends.bookingId, id), eq(bookingEmailSends.kind, reminderKey(send.minutesBefore))));
      console.error("[email] reminder failed", id, err);
      await recordBookingEvent(data.booking, "messaging.reminder_email", { type: "worker", id: "reminders" }, { transport: mailTransportName() }, "failed", "send_failed");
    }
  }
  return sent;
}

/** Pro: a thank-you email after the visit, with a link to book again. No-shows don't get one. */
async function sendFollowUpEmails(now: Date): Promise<number> {
  const due = await db
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .where(
      and(
        eq(bookings.status, "confirmed"),
        ne(bookings.attendance, "no_show"),
        isNotNull(clients.email),
        isNotNull(businesses.followUpEmail),
        lte(bookings.endAt, now),
        gt(bookings.endAt, new Date(now.getTime() - (Math.max(...FOLLOW_UP_CHOICES) + 3 * 1440) * 60_000)),
        sql`${bookings.endAt} + make_interval(mins => (${businesses.followUpEmail}->>'minutesAfter')::int) <= ${now.toISOString()}::timestamptz`,
        sql`not exists (select 1 from ${bookingEmailSends} s where s.booking_id = ${bookings.id} and s.kind = ${FOLLOW_UP_KEY})`,
      ),
    )
    .limit(200);
  let sent = 0;
  for (const { id } of due) {
    const data = await getBookingById(id);
    if (!data?.client.email || !(await claimSend(id, [FOLLOW_UP_KEY]))) continue;
    const f = data.business.followUpEmail;
    // Off Pro, or the visit is too long ago: marked done without sending.
    if (!f || !hasPro(data.business) || !followUpDue(f, data.booking.endAt, now)) continue;
    const tz = data.booking.inviteeTimezone ?? data.business.timezone;
    const vars = emailVars(data, tz);
    const message = renderEmail(f.message || "Thanks for visiting [business], [name]. We hope to see you again soon.", vars);
    const { html, text } = layout(
      `Thank you from ${data.business.name}`,
      [["Your visit", `${data.service.name}, ${formatDate(data.booking.startAt, tz)}`]],
      { label: "Book again", url: appUrl(`/${data.business.slug}`) },
      `You booked ${data.business.name} on CalBuz.`,
      message,
    );
    try {
      await sendMail({ to: data.client.email, subject: f.subject ? renderEmail(f.subject, vars) : `Thank you from ${data.business.name}`, html, text });
      sent++;
      await recordBookingEvent(data.booking, "messaging.follow_up_email", { type: "worker", id: "reminders" }, { transport: mailTransportName() });
    } catch (err) {
      await db.delete(bookingEmailSends).where(and(eq(bookingEmailSends.bookingId, id), eq(bookingEmailSends.kind, FOLLOW_UP_KEY)));
      console.error("[email] follow-up failed", id, err);
    }
  }
  return sent;
}

/** Automatic emails: reminders before bookings, follow-ups after, and confirmations that didn't go out. */
export async function sendDueReminders(now = new Date()): Promise<{ reminders: number; followUps: number; confirmations: number }> {
  const reminders = await sendReminderEmails(now);
  const followUps = await sendFollowUpEmails(now);
  // Retry confirmations that didn't go out (best-effort sends can be cut short).
  const unsent = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        or(isNull(bookings.confirmationEmailAt), and(eq(bookings.source, "online"), isNull(bookings.ownerNotifiedAt))),
        gt(bookings.startAt, now),
        lt(bookings.createdAt, new Date(now.getTime() - 2 * 60 * 1000)),
      ),
    )
    .limit(100);
  let confirmations = 0;
  for (const { id } of unsent) {
    try {
      await sendBookingEmails(id);
      confirmations++;
    } catch (err) {
      console.error("[email] confirmation retry failed", id, err);
    }
  }
  await recordEventSafe({
    key: "job.reminders.run",
    category: "system",
    actor: { type: "worker", id: "reminders" },
    channel: "job",
    result: "ok",
    metadata: { reminders, followUps, confirmations, retried: unsent.length, transport: mailTransportName() },
  });
  return { reminders, followUps, confirmations };
}
