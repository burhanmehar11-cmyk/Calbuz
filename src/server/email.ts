import "server-only";
import { and, eq, gt, isNotNull, isNull, lt, lte } from "drizzle-orm";
import nodemailer, { type Transporter } from "nodemailer";
import { db } from "@/db";
import { bookings, clients, users } from "@/db/schema";
import { buildIcs } from "@/lib/ics";
import { formatMoney } from "@/lib/money";
import { formatDate, formatTime } from "@/lib/time";
import { recordEventSafe } from "./activity";
import { getBookingById, recordBookingEvent, type BookingWithRelations } from "./bookings";
import { appUrl, manageUrl } from "./messages";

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
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  ics?: { filename: string; content: string; method?: "PUBLISH" | "CANCEL" };
}

export async function sendMail(mail: Mail): Promise<void> {
  const from = process.env.MAIL_FROM ?? "CalBuz <bookings@calbuz.com>";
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
    description: [staff ? `With ${staff.name}` : null, `Booking #${booking.code}`, `Change or cancel: ${manageUrl(booking)}`]
      .filter(Boolean)
      .join("\n"),
    location: business.address ?? service.locationDetail ?? undefined,
    url: manageUrl(booking),
    organizerName: business.name,
  });
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A plain, readable email: heading, a few rows, one button. */
function layout(heading: string, rows: [string, string][], button: { label: string; url: string }, footer: string) {
  const html = `<!doctype html><html><body style="margin:0;background:#F6F7FC;font-family:'DM Sans',Arial,Helvetica,sans-serif;color:#0E0F17">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="max-width:520px;background:#fff;border:1px solid #DCDDE9;border-radius:24px" cellpadding="0" cellspacing="0">
<tr><td style="padding:24px 24px 8px"><h1 style="margin:0;font-size:20px">${esc(heading)}</h1></td></tr>
<tr><td style="padding:8px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${rows.map(([k, v]) => `<tr><td style="padding:6px 0;color:#56596D;font-size:14px;width:35%;vertical-align:top">${esc(k)}</td><td style="padding:6px 0;font-size:15px;font-weight:bold">${esc(v)}</td></tr>`).join("")}
</table></td></tr>
<tr><td style="padding:16px 24px 24px"><a href="${esc(button.url)}" style="display:inline-block;background:#3B35E1;color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:12px">${esc(button.label)}</a></td></tr>
</table>
<p style="color:#56596D;font-size:12px;margin:16px 0 0">${esc(footer)}</p>
</td></tr></table></body></html>`;
  const text = `${heading}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${button.label}: ${button.url}\n\n${footer}`;
  return { html, text };
}

function whenRows(data: BookingWithRelations, tz: string): [string, string][] {
  const { booking, business, service, staff } = data;
  const rows: [string, string][] = [
    ["Service", service.name],
    ["When", `${formatDate(booking.startAt, tz)}, ${formatTime(booking.startAt, tz)} (${tz.replace(/_/g, " ")})`],
  ];
  if (staff) rows.push(["With", staff.name]);
  if (business.address) rows.push(["Where", business.address]);
  const outstanding = booking.amountDueMinor - booking.amountPaidMinor;
  if (booking.paymentStatus === "due" && outstanding > 0) {
    rows.push(["Deposit due", `${formatMoney(outstanding, business.currency)}${business.paymentInstructions ? `: ${business.paymentInstructions}` : ""}`]);
  } else if (booking.paymentStatus === "pay_at_visit" && outstanding > 0) {
    rows.push(["Pay at visit", formatMoney(outstanding, business.currency)]);
  }
  rows.push(["Booking", `#${booking.code}`]);
  return rows;
}

/** Client confirmation (with calendar file) and a note to the owner. Safe to call twice. */
export async function sendBookingEmails(bookingId: string): Promise<void> {
  const data = await getBookingById(bookingId);
  if (!data || data.booking.confirmationEmailAt) return;
  const { booking, business, service, client } = data;
  // Claim the send first so a parallel run (after() and the cron) can't send it twice.
  const claimed = await db
    .update(bookings)
    .set({ confirmationEmailAt: new Date() })
    .where(and(eq(bookings.id, booking.id), isNull(bookings.confirmationEmailAt)))
    .returning({ id: bookings.id });
  if (claimed.length === 0) return;

  const owner = await db.query.users.findFirst({ where: eq(users.id, business.ownerId) });
  const pending = booking.status === "pending_approval";
  try {
    if (client.email && booking.status !== "cancelled") {
      const tz = booking.inviteeTimezone ?? business.timezone;
      const { html, text } = layout(
        pending ? `Request sent to ${business.name}` : `You're booked with ${business.name}`,
        whenRows(data, tz),
        { label: "View, change or cancel", url: manageUrl(booking) },
        pending ? `${business.name} will confirm your time.` : "The calendar file is attached. See you then!",
      );
      await sendMail({
        to: client.email,
        replyTo: owner?.email,
        subject: pending ? `Request: ${service.name} on ${formatDate(booking.startAt, tz)}` : `Confirmed: ${service.name} on ${formatDate(booking.startAt, tz)}`,
        html,
        text,
        ics: pending ? undefined : { filename: `booking-${booking.code}.ics`, content: bookingIcs(data) },
      });
    }
    if (owner) {
      const tz = business.timezone;
      const rows = whenRows(data, tz);
      rows.unshift(["Client", [client.name, client.phone, client.email].filter(Boolean).join(" · ")]);
      for (const [q, a] of Object.entries(booking.answers ?? {})) rows.push([q, a]);
      const { html, text } = layout(
        pending ? `New request: ${client.name}` : `New booking: ${client.name}`,
        rows,
        { label: pending ? "Approve or decline" : "Open in CalBuz", url: appUrl(`/app?date=${formatDateKeyIn(booking.startAt, tz)}`) },
        "You get this email for each online booking.",
      );
      await sendMail({ to: owner.email, replyTo: client.email ?? undefined, subject: `${pending ? "Request" : "Booked"}: ${service.name}, ${formatDate(booking.startAt, tz)} ${formatTime(booking.startAt, tz)}`, html, text });
    }
  } catch (err) {
    // Release the claim so the next cron run retries.
    await db.update(bookings).set({ confirmationEmailAt: null }).where(eq(bookings.id, booking.id));
    await recordBookingEvent(booking, "messaging.confirmation_email", { type: "worker", id: "mailer" }, { transport: mailTransportName() }, "failed", "send_failed");
    throw err;
  }
  await recordBookingEvent(booking, "messaging.confirmation_email", { type: "worker", id: "mailer" }, {
    transport: mailTransportName(),
    to_client: !!client.email,
  });
}

/** "smtp" when SMTP_URL is set; "log" when emails only go to the server log (not delivered). */
export function mailTransportName(): "smtp" | "log" {
  return process.env.SMTP_URL ? "smtp" : "log";
}

function formatDateKeyIn(instant: Date, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
}

/** Email reminders for confirmed bookings starting within the next 24 hours. */
export async function sendDueReminders(now = new Date()): Promise<{ reminders: number; confirmations: number }> {
  const soon = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const due = await db
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .where(
      and(
        eq(bookings.status, "confirmed"),
        isNull(bookings.reminderEmailAt),
        isNotNull(clients.email),
        gt(bookings.startAt, now),
        lte(bookings.startAt, soon),
        // Booked less than an hour before? The confirmation is reminder enough.
        lt(bookings.createdAt, new Date(now.getTime() - 60 * 60 * 1000)),
      ),
    )
    .limit(200);

  let reminders = 0;
  for (const { id } of due) {
    const claimed = await db
      .update(bookings)
      .set({ reminderEmailAt: new Date() })
      .where(and(eq(bookings.id, id), isNull(bookings.reminderEmailAt)))
      .returning({ id: bookings.id });
    if (claimed.length === 0) continue;
    const data = await getBookingById(id);
    if (!data?.client.email) continue;
    const tz = data.booking.inviteeTimezone ?? data.business.timezone;
    const { html, text } = layout(
      `Reminder: ${data.service.name} with ${data.business.name}`,
      whenRows(data, tz),
      { label: "View, change or cancel", url: manageUrl(data.booking) },
      "Can't make it? Please cancel or change your time so someone else can book it.",
    );
    try {
      await sendMail({
        to: data.client.email,
        subject: `Reminder: ${data.service.name}, ${formatDate(data.booking.startAt, tz)} ${formatTime(data.booking.startAt, tz)}`,
        html,
        text,
      });
      reminders++;
      await recordBookingEvent(data.booking, "messaging.reminder_email", { type: "worker", id: "reminders" }, { transport: mailTransportName() });
    } catch (err) {
      await db.update(bookings).set({ reminderEmailAt: null }).where(eq(bookings.id, id));
      console.error("[email] reminder failed", id, err);
      await recordBookingEvent(data.booking, "messaging.reminder_email", { type: "worker", id: "reminders" }, { transport: mailTransportName() }, "failed", "send_failed");
    }
  }

  // Retry confirmations that didn't go out (best-effort sends can be cut short).
  const unsent = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        isNull(bookings.confirmationEmailAt),
        eq(bookings.source, "online"),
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
    metadata: { reminders, confirmations, due: due.length, retried: unsent.length, transport: mailTransportName() },
  });
  return { reminders, confirmations };
}
