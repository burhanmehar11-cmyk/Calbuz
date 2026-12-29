import { returnedByCancelling, returnedSince } from "./gift-money";
import { canInviteGuests } from "./guest-access";
import { hasPro, hasTeam } from "@/lib/access";
import { meetingLabel } from "@/lib/meetings";
import "server-only";
import { and, desc, eq, gt, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import nodemailer, { type Transporter } from "nodemailer";
import { db } from "@/db";
import { bookingEmailSends, bookings, businesses, clients, reviews, users, type Review } from "@/db/schema";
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
import { emailShell, type ShellInput, type ShellRow } from "@/lib/email-shell";
import { en, msg, plainOrder, type T } from "@/lib/i18n";
import { isOpenPolicy, policyLines, policyOf } from "@/lib/booking-policy";
import { bookingTotal, isDeposit } from "@/lib/booking-price";
import { extrasText } from "@/lib/extras";
import { formatMoney } from "@/lib/money";
import { taxOnTop, taxText } from "@/lib/tax";
import { ASK_AGAIN_DAYS, canReview, REVIEWED_DAYS, reviewSettings, starText } from "@/lib/reviews";
import { siteUrl } from "@/lib/seo";
import { formatDate, formatTime } from "@/lib/time";
import { headerName, whiteLabel, whiteLabelEmail } from "@/lib/white-label";
import { recordEventSafe } from "./activity";
import { emailWords } from "./email-language";
import { businessFrom } from "./sender";
import { getBookingById, recordBookingEvent, type BookingWithRelations } from "./bookings";
import { appUrl, bookingPageUrl, clientUrl, manageUrl } from "./messages";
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
  businessId?: string;
  to: string;
  /** Defaults to MAIL_FROM (booking emails); CalBuz's own messages pass helloFrom(). */
  from?: string;
  /** Goes to the business's client: carries the business's name as the sender on Pro. */
  toClient?: boolean;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  ics?: { filename: string; content: string; method?: "PUBLISH" | "CANCEL" };
  /** One-click unsubscribe (RFC 8058) for product announcements. */
  unsubscribe?: { url: string; post: string };
}

const sharedFrom = () => process.env.MAIL_FROM ?? "CalBuz <bookings@calbuz.com>";
const sharedAddress = () => sharedFrom().match(/<([^>]+)>/)?.[1] ?? sharedFrom();

/** White label without an address of its own: the business's name on CalBuz's shared sending address. */
function namedFrom(b: Parameters<typeof whiteLabel>[0] & { name: string }) {
  if (!whiteLabel(b)) return null;
  return `"${headerName(b.name)}${whiteLabelEmail(b) ? "" : " via CalBuz"}" <${sharedAddress()}>`;
}

export async function sendMail(mail: Mail): Promise<void> {
  const subject = plainOrder(mail.subject);
  // Recheck at dispatch even when a job or request loaded the workspace before suspension.
  const owner = mail.businessId
    ? await db.query.businesses.findFirst({
        where: and(eq(businesses.id, mail.businessId), isNull(businesses.suspendedAt)),
        columns: { id: true, name: true, plan: true, trialEndsAt: true, paddleSubscriptionId: true, senderEmail: true, senderName: true, senderVerifiedAt: true },
      })
    : null;
  if (mail.businessId && !owner) throw new Error("Workspace mail disabled");
  // A business with its own verified sender sends its emails from that address.
  const from =
    mail.from ?? (owner ? (businessFrom(owner, hasTeam(owner)) ?? (mail.toClient ? namedFrom(owner) : null)) : null) ?? sharedFrom();
  const t = getTransport();
  if (!t) {
    if (!mail.from && from !== sharedFrom()) console.info(`[email-from] to=${mail.to} from=${from}`);
    console.info(`[email] to=${mail.to} subject="${subject}"\n${mail.text}`);
    return;
  }
  await t.sendMail({
    from,
    to: mail.to,
    replyTo: mail.replyTo,
    subject,
    text: mail.text,
    html: mail.html,
    headers: mail.unsubscribe
      ? { "List-Unsubscribe": `<${mail.unsubscribe.post}>, <${mail.unsubscribe.url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
      : undefined,
    attachments: mail.ics
      ? [{ filename: mail.ics.filename, content: mail.ics.content, contentType: "text/calendar; charset=utf-8" }]
      : undefined,
  });
}

/**
 * The event's id, the same for a booking's whole life: calendars use it to move the event they have
 * instead of adding another. Bookings made before 2027 keep the longer id their calendars already know.
 */
const icsUid = (b: { id: string; createdAt: Date }) => (b.createdAt < new Date("2027-01-01T00:00:00Z") ? `${b.id}@calbuz.com` : b.id);

/** The organizer calendars show: the business's own address, else CalBuz's shared one, else (white label) nobody. */
function icsOrganizer(b: BookingWithRelations["business"]) {
  if (hasTeam(b) && b.senderEmail && b.senderVerifiedAt) return { name: b.senderName || b.name, email: b.senderEmail };
  return whiteLabel(b) ? null : { name: b.name, email: sharedAddress() };
}

export function bookingIcs(data: BookingWithRelations, opts: { guest?: boolean } = {}): string {
  const { booking, business, service, staff } = data;
  // A guest's copy leaves out the booker's private manage link.
  const manage = opts.guest ? null : manageUrl(business, booking);
  const t = emailWords(business, booking.language);
  return buildIcs({
    uid: icsUid(booking),
    unbranded: whiteLabel(business),
    start: booking.startAt,
    end: booking.endAt,
    title: `${service.name}, ${business.name}`,
    description: [
      staff ? t("With {names}", { names: t.list(data.hosts.map((h) => h.name)) }) : null,
      t("Booking #{code}", { code: booking.code }),
      manage ? `${t("Change or cancel")}: ${manage}` : t("Booked by {name}", { name: data.client.name }),
    ]
      .filter(Boolean)
      .join("\n"),
    location: booking.meetingUrl ?? business.address ?? service.locationDetail ?? undefined,
    url: manage ?? bookingPageUrl(business),
    organizer: icsOrganizer(business),
    sequence: booking.rescheduleCount,
  });
}

type LayoutOptions = { t?: T; badge?: ShellInput["badge"]; noteLink?: ShellInput["noteLink"]; business?: BookingWithRelations["business"] | null };

/** Whose email it is: on Pro the business's own look and nothing of CalBuz's. */
function dressedFor(b: BookingWithRelations["business"]): Pick<ShellInput, "origin" | "brand" | "business"> {
  const logoUrl = b.logoId ? clientUrl(b, `/api/logos/${b.logoId}?format=png`) : null;
  return {
    origin: appUrl(),
    brand: whiteLabel(b) ? { name: b.name, logoUrl, color: b.brandColor, url: bookingPageUrl(b), address: b.address } : null,
    business: { name: b.name, logoUrl },
  };
}
const sentFor = (b: { name: string }, t: T = en) => t("Sent for {name} by CalBuz, the online booking page.", { name: b.name });

/** An email to a business's client that isn't about a booking they have. `footer` says why they get it. */
export function clientLayout(b: BookingWithRelations["business"], i: Omit<ShellInput, "origin" | "brand" | "business" | "unsubscribeUrl">) {
  return emailShell({ ...i, ...dressedFor(b), footer: whiteLabelEmail(b) ? i.footer : `${i.footer} ${sentFor(b, i.t)}` });
}

const TO_OWNER = "Sent by CalBuz to the owner of this booking page.";

/** An email to the owner of a booking page that isn't about one booking. */
export const ownerLayout = (i: Omit<ShellInput, "origin" | "brand" | "business" | "footer" | "unsubscribeUrl">) =>
  emailShell({ ...i, origin: appUrl(), footer: TO_OWNER });

/** One email: heading, a few rows, one button. With `business` it goes to that business's client, in its own look on Pro. */
function layout(
  heading: string,
  rows: ShellRow[],
  button: { label: string; url: string },
  footer: string,
  intro?: string | null,
  opts: LayoutOptions = {},
) {
  const b = opts.business;
  const t = opts.t ?? en;
  return emailShell({
    t,
    ...(b ? dressedFor(b) : { origin: appUrl() }),
    preheader: rows.find(([k]) => k === "When")?.[1] ?? undefined,
    badge: opts.badge,
    heading,
    paragraphs: intro ? [intro] : [],
    rows,
    button,
    note: footer,
    noteLink: opts.noteLink,
    footer: !b
      ? TO_OWNER
      : whiteLabelEmail(b)
        ? t("You're getting this because of a booking with {name}.", { name: b.name })
        : sentFor(b, t),
  });
}

/**
 * People the booker invited get their own short copy: when and where, and the
 * calendar file. The booker's manage link stays private; changes go through them.
 */
/** A cancelled booking's guests hear it's off, whoever cancelled. */
export async function sendGuestCancelledEmails(bookingId: string): Promise<void> {
  const data = await getBookingById(bookingId);
  if (!data || data.booking.status !== "cancelled" || !data.booking.guestEmails?.length || data.booking.endAt < new Date()) return;
  const owner = await db.query.users.findFirst({ where: eq(users.id, data.business.ownerId) });
  await sendGuestEmails(data, "cancelled", owner?.email);
}

export async function sendGuestEmails(
  data: BookingWithRelations,
  kind: "confirmed" | "moved" | "reminder" | "cancelled",
  replyTo?: string | null,
): Promise<number> {
  const guests = data.booking.guestEmails ?? [];
  if (!guests.length || !(await canInviteGuests(db, data.business.id))) return 0;
  const { booking, business, service, client } = data;
  const t = emailWords(business, booking.language);
  const tz = booking.inviteeTimezone ?? business.timezone;
  const rows = whenRows(data, tz, null, t).filter(([k]) => ["Service", "When", "With", "Where"].includes(k) || k.startsWith("Join on"));
  rows.push(["Booked by", client.name, t("Booked by")]);
  const what = { service: service.name, business: business.name, client: client.name };
  const heading =
    kind === "cancelled"
      ? t("Cancelled: {service} with {business}", what)
      : kind === "moved"
        ? t("New time: {service} with {business}", what)
        : kind === "reminder"
          ? t("Reminder: {service} with {business}", what)
          : t("{client} invited you to {service} with {business}", what);
  const at = { service: service.name, date: t.date(booking.startAt, tz), time: t.time(booking.startAt, tz) };
  const subject =
    kind === "cancelled"
      ? t("Cancelled: {service} on {date}", at)
      : kind === "moved"
        ? t("Moved: {service} on {date}", at)
        : kind === "reminder"
          ? t("Reminder: {service}, {date} {time}", at)
          : t("Invitation: {service} on {date}", at);
  const button = booking.meetingUrl && kind !== "cancelled" ? { label: t("Join link"), url: booking.meetingUrl } : { label: t("Visit {name}", { name: business.name }), url: bookingPageUrl(business) };
  const footer =
    kind === "cancelled"
      ? t("{name}'s booking was cancelled, so this time is off your calendar.", { name: client.name })
      : [t("{name} added you as a guest. To change the time, ask them.", { name: client.name }), kind === "reminder" ? "" : t("The calendar file is attached.")].filter(Boolean).join(" ");
  const badge =
    kind === "cancelled"
      ? { label: t("Cancelled"), tone: "bad" as const }
      : kind === "moved"
        ? { label: t("Time changed"), tone: "info" as const }
        : kind === "reminder"
          ? { label: t("Reminder"), tone: "info" as const }
          : { label: t("You're invited"), tone: "good" as const };
  const { html, text } = layout(heading, rows, button, footer, null, { t, badge, business });
  let sent = 0;
  for (const to of guests) {
    try {
      await sendMail({ businessId: business.id,
        toClient: true,
        to,
        replyTo: replyTo ?? client.email ?? undefined,
        subject,
        html,
        text,
        ics: kind === "confirmed" || kind === "moved" ? { filename: `booking-${booking.code}.ics`, content: bookingIcs(data, { guest: true }) } : undefined,
      });
      sent++;
    } catch (err) {
      console.error("[email] guest email failed", booking.id, err);
    }
  }
  return sent;
}

/** The business's policy in a sentence or two, for client emails; null when there's nothing to say. */
function policyNote(business: BookingWithRelations["business"], t: T): string | null {
  const rules = policyOf(business);
  const own = business.policyText?.trim();
  if (isOpenPolicy(rules)) return own ? own : null;
  return [policyLines(rules, t).join(" "), own].filter(Boolean).join(" ");
}

/**
 * A client cancelled from their booking page: the owner hears about it (with
 * the reason, if given) and the client gets a note that it's done.
 */
export async function sendClientCancelledEmails(bookingId: string): Promise<void> {
  const data = await getBookingById(bookingId);
  if (!data || data.booking.status !== "cancelled") return;
  const { booking, business, service, client } = data;
  const [owner, back] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.id, business.ownerId) }),
    returnedByCancelling(booking, business.timezone),
  ]);
  try {
    if (owner) {
      const { html, text } = layout(
        `${client.name} cancelled`,
        [...ownerRows(data, "cancelled"), ...backRows(back, business)],
        { label: "Open in CalBuz", url: appUrl(`/app/bookings`) },
        booking.amountPaidMinor > 0 ? "They had paid: refund them under your own policy if it applies." : "The time is open again for others to book.",
        null,
        { badge: { label: "Cancelled", tone: "bad" } }
      );
      await sendMail({ businessId: business.id, to: owner.email, replyTo: client.email ?? undefined, subject: ownerSubject(data, "Cancelled"), html, text });
    }
    if (client.email) {
      const t = emailWords(business, booking.language);
      const tz = booking.inviteeTimezone ?? business.timezone;
      const rows = whenRows(data, tz, null, t).filter(([k]) => ["Service", "When", "With", "Booking"].includes(k));
      const { html, text } = layout(
        t("Your booking with {name} is cancelled", { name: business.name }),
        [...rows, ...backRows(back, business, t)],
        { label: t("Book another time"), url: bookingPageUrl(business) },
        [back ? backNote(back, business, t) : null, business.policyText?.trim()].filter(Boolean).join(" ") || t("Thanks for letting us know."),
        null,
        { t, badge: { label: t("Cancelled"), tone: "bad" }, business }
      );
      await sendMail({ businessId: business.id, toClient: true, to: client.email, replyTo: owner?.email, subject: t("Cancelled: {service} on {date}", { service: service.name, date: t.date(booking.startAt, tz) }), html, text });
    }
    await recordBookingEvent(booking, "messaging.cancellation_email", { type: "worker", id: "mailer" }, { transport: mailTransportName(), to_client: !!client.email, to_owner: !!owner });
  } catch (err) {
    console.error("[email] cancellation email failed", bookingId, err);
    await recordBookingEvent(booking, "messaging.cancellation_email", { type: "worker", id: "mailer" }, { transport: mailTransportName() }, "failed", "send_failed");
  }
}

type GiftBack = NonNullable<Awaited<ReturnType<typeof returnedByCancelling>>>;
const backRows = (back: GiftBack | null, b: BookingWithRelations["business"], t: T = en): ShellRow[] =>
  back ? [["Back on the gift card", t.money(back.amountMinor, b.currency), t("Back on the gift card")]] : [];
const backNote = (back: GiftBack, b: BookingWithRelations["business"], t: T) =>
  back.usable ? t("You can use the gift card again for another time.") : t("That gift card can’t be used any more, so please ask {name} about the money.", { name: b.name });

/**
 * The business cancelled a booking, or didn't take a request, and a gift card got its money back. Whoever paid with it
 * hears that, since they can't see it anywhere else.
 */
export async function sendGiftReturnedEmail(bookingId: string, since?: Date): Promise<void> {
  const data = await getBookingById(bookingId);
  const to = data?.client.email;
  if (!data || !to) return;
  const { booking, business, service } = data;
  const from = since ?? booking.cancelledAt;
  const back = from && (await returnedSince(booking.id, from, business.timezone));
  if (!back) return;
  const tz = booking.inviteeTimezone ?? business.timezone;
  const t = emailWords(business, booking.language);
  const cancelled = booking.status === "cancelled";
  const rows = whenRows(data, tz, null, t).filter(([k]) => ["Service", "When", "With", "Booking"].includes(k));
  const { html, text } = layout(
    cancelled ? t("Your booking with {name} is cancelled", { name: business.name }) : t("{name} didn’t answer your request", { name: business.name }),
    [...rows, ...backRows(back, business, t)],
    { label: t("Book another time"), url: bookingPageUrl(business) },
    backNote(back, business, t),
    null,
    { t, badge: { label: cancelled ? t("Cancelled") : t("Not booked"), tone: "bad" }, business },
  );
  const owner = await db.query.users.findFirst({ where: eq(users.id, business.ownerId) });
  await sendMail({ businessId: business.id, toClient: true, to, replyTo: owner?.email, subject: t(cancelled ? msg("Cancelled: {service} on {date}") : msg("Not booked: {service} on {date}"), { service: service.name, date: t.date(booking.startAt, tz) }), html, text });
}

/** How the client can pay what they owe: checkout in CalBuz, the business's own methods, or neither. */
async function payWay(data: BookingWithRelations): Promise<"online" | "direct" | null> {
  if (!hasPro(data.business)) return null;
  if ((await payOptions(data.business, data.booking)).length) return "online";
  if (claimable(data.booking) && (await listMethods(data.business.id)).length) return "direct";
  return null;
}

/** The labels stay English in the first place, to pick rows by; `t` puts the shown ones beside them. */
function whenRows(data: BookingWithRelations, tz: string, pay: "online" | "direct" | null = null, t: T = en): ShellRow[] {
  const { booking, business, service, staff } = data;
  const rows: ShellRow[] = [];
  const add = (label: string, value: string) => rows.push([label, value, t(label)]);
  const money = (minor: number) => t.money(minor, business.currency);
  add(msg("Service"), service.name);
  add(msg("When"), `${t.date(booking.startAt, tz)}${t.comma}${t.time(booking.startAt, tz)} (${tz.replace(/_/g, " ")})`);
  if (booking.extras?.length) add(msg("Extras"), extrasText(booking.extras));
  const minutes = Math.round((booking.endAt.getTime() - booking.startAt.getTime()) / 60000);
  if (minutes !== service.durationMinutes && minutes > 0) add(msg("Length"), t.duration(minutes));
  if (booking.guestEmails?.length) add(msg("Guests"), booking.guestEmails.join(", "));
  if (booking.packageSize) add(msg("Package"), t.n(booking.packageSize, "{n} session · one total payment", "{n} sessions · one total payment"));
  if (booking.packageRootId) add(msg("Package"), t("Included in your paid package"));
  if (staff) add(msg("With"), t.list(data.hosts.map((h) => h.name)));
  if (booking.meetingUrl) {
    const app = meetingLabel(booking.meetingProvider);
    rows.push([`Join on ${app}`, booking.meetingUrl, t("Join on {name}", { name: app })]);
  } else if (business.address) add(msg("Where"), business.address);
  const outstanding = booking.amountDueMinor - booking.amountPaidMinor;
  const deposit = isDeposit(booking, service);
  const label = deposit ? msg("Deposit due") : msg("To pay");
  const total = bookingTotal(booking, service);
  if (booking.giftMinor || taxOnTop(booking.tax) || (booking.extras?.length && deposit && booking.paymentStatus !== "none")) {
    const tax = taxText(booking.tax, business.currency, 1, t);
    add(msg("Total"), tax ? t("{amount}, including {tax}", { amount: money(total), tax }) : money(total));
  }
  if (booking.giftMinor) {
    add(msg("Paid by gift card"), money(booking.giftMinor));
    // Nothing else says so: on Free there's no payment status, and here a deposit is paid already.
    const left = total - booking.amountPaidMinor;
    if (left > 0 && (booking.paymentStatus === "none" || booking.paymentStatus === "deposit_paid")) add(msg("Left to pay"), money(left));
  }
  if (booking.paymentStatus === "due" && outstanding > 0 && pay) {
    add(label, t(pay === "online" ? msg("{amount}: pay online from your booking page") : msg("{amount}: see how to pay on your booking page"), { amount: money(outstanding) }));
  } else if (booking.paymentStatus === "due" && outstanding > 0) {
    add(label, `${money(outstanding)}${business.paymentInstructions ? `: ${business.paymentInstructions}` : ""}`);
  } else if (booking.paymentStatus === "pay_at_visit" && outstanding > 0) {
    add(msg("Pay at visit"), money(outstanding));
  }
  add(msg("Booking"), `#${booking.code}`);
  return rows;
}

/** What the owner sees about a booking, and the colleagues who get a copy. In the business's time zone. */
export function ownerRows(data: BookingWithRelations, change: "saved" | "moved" | "cancelled", { answers = true } = {}): ShellRow[] {
  const { booking, business, client } = data;
  const tz = business.timezone;
  const rows = whenRows(data, tz).filter(([k]) => change !== "cancelled" || !["Deposit due", "To pay", "Pay at visit", "Left to pay"].includes(k));
  rows.unshift(["Client", [client.name, client.phone, client.email].filter(Boolean).join(" · ")]);
  if (change === "cancelled") {
    if (booking.cancelReason) rows.push(["Reason", booking.cancelReason]);
    if (booking.amountPaidMinor > 0) rows.push(["Paid", formatMoney(booking.amountPaidMinor, business.currency)]);
  } else if (change === "moved") {
    if (booking.previousStartAt) rows.splice(3, 0, ["Was", `${formatDate(booking.previousStartAt, tz)}, ${formatTime(booking.previousStartAt, tz)}`]);
    if (booking.rescheduleReason) rows.push(["Reason", booking.rescheduleReason]);
  } else if (answers) {
    rows.push(...Object.entries(booking.answers ?? {}));
  }
  return rows;
}

/** "Booked: Colour, Wed, 6 Jan 10:00 AM". */
export const ownerSubject = ({ booking, business, service }: BookingWithRelations, tag: string) =>
  `${tag}: ${service.name}, ${formatDate(booking.startAt, business.timezone)} ${formatTime(booking.startAt, business.timezone)}`;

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
  const forOwner =
    (booking.source === "online" || !!booking.rescheduledAt) &&
    !booking.ownerNotifiedAt &&
    (
      await db
        .update(bookings)
        .set({ ownerNotifiedAt: now })
        .where(and(eq(bookings.id, booking.id), isNull(bookings.ownerNotifiedAt)))
        .returning({ id: bookings.id })
    ).length > 0;
  if (!forClient && !forOwner) return;
  // A client's move: they get a new confirmation and the owner hears about it. An email for the client alone after
  // that is the owner's yes to a request that had moved.
  const moved = !!booking.rescheduledAt && forOwner;

  const owner = await db.query.users.findFirst({ where: eq(users.id, business.ownerId) });
  const pending = booking.status === "pending_approval";
  // A desk booking entered after the visit (or a late retry) gets no confirmation.
  const toClient = forClient && !!client.email && booking.status !== "cancelled" && booking.endAt > now;
  let sentToClient = false;
  try {
    if (toClient) {
      const t = emailWords(business, booking.language);
      const tz = booking.inviteeTimezone ?? business.timezone;
      const pay = await payWay(data);
      const rows = whenRows(data, tz, pay, t);
      if (booking.queueTicket && !pending) rows.splice(rows.length - 1, 0, ["Queue ticket", `#${booking.queueTicket}`, t("Queue ticket")]);
      const owed = { amount: t.money(booking.amountDueMinor - booking.amountPaidMinor, business.currency) };
      if (moved && booking.previousStartAt) rows.splice(2, 0, ["Was", `${t.date(booking.previousStartAt, tz)}${t.comma}${t.time(booking.previousStartAt, tz)}`, t("Was")]);
      const policy = policyNote(business, t);
      const name = { name: business.name };
      const { html, text } = layout(
        moved ? t("Your booking with {name} has moved", name) : pending ? t("Request sent to {name}", name) : t("You're booked with {name}", name),
        rows,
        {
          label:
            pay === "online"
              ? t("Pay {amount} online", owed)
              : pay === "direct"
                ? t("How to pay {amount}", owed)
                : booking.packageSize || booking.packageRootId ? t("Manage package") : booking.queueTicket && !pending ? t("Live queue, change or cancel") : t("View, change or cancel"),
          url: manageUrl(business, booking),
        },
        [
          pending
            ? t("{name} will confirm your time. You'll get another email when they do.", name)
            : booking.packageSize && !moved
              ? t("Save this private link. Once full payment is confirmed you can book your remaining sessions here.")
              : booking.queueTicket
                ? t("The calendar file is attached. On the day, open your booking page to see your live wait.")
                : moved
                  ? t("The updated calendar file is attached. See you then!")
                  : t("The calendar file is attached. See you then!"),
          policy,
        ]
          .filter(Boolean)
          .join(" "),
        null,
        {
          t,
          badge: moved ? { label: t("Booking moved"), tone: "info" } : pending ? { label: t("Waiting for confirmation"), tone: "warn" } : { label: t("Booking confirmed"), tone: "good" },
          business,
        },
      );
      const at = { service: service.name, date: t.date(booking.startAt, tz) };
      await sendMail({ businessId: business.id,
        toClient: true,
        to: client.email!,
        replyTo: owner?.email,
        subject: moved ? t("Rescheduled: {service} on {date}", at) : pending ? t("Request: {service} on {date}", at) : t("Confirmed: {service} on {date}", at),
        html,
        text,
        ics: pending ? undefined : { filename: `booking-${booking.code}.ics`, content: bookingIcs(data) },
      });
      sentToClient = true;
      if (!pending) await sendGuestEmails(data, moved ? "moved" : "confirmed", owner?.email);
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
      const { html, text } = layout(
        moved ? `${client.name} moved their booking` : pending ? `New request: ${client.name}` : `New booking: ${client.name}`,
        ownerRows(data, moved ? "moved" : "saved"),
        { label: pending ? "Approve or decline" : "Open in CalBuz", url: appUrl(`/app?date=${formatDateKeyIn(booking.startAt, business.timezone)}`) },
        moved ? "Clients can change their time within your policy (Settings → Cancellations and changes)." : "You get this email for each online booking.",
        // Say whether the client has their own copy, so the owner knows if they need to send one.
        sentToClient || (booking.confirmationEmailAt && client.email)
          ? `✓ ${client.name} has been emailed ${moved ? "the new time" : pending ? "a note that their request is waiting for you" : "their booking confirmation"}${pending ? "" : " with a calendar invite"} at ${client.email}.`
          : `${client.name} didn't leave an email address, so no confirmation was emailed. You can send the details on WhatsApp from the booking in CalBuz.`,
        { badge: moved ? { label: "Rescheduled", tone: "info" } : pending ? { label: "Needs your approval", tone: "warn" } : { label: "New booking", tone: "good" } }
      );
      const subject = ownerSubject(data, moved ? "Rescheduled" : pending ? "Request" : "Booked");
      await sendMail({ businessId: business.id, to: owner.email, replyTo: client.email ?? undefined, subject, html, text });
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
    null,
    { badge: { label: "Payment to check", tone: "warn" } }
  );
  try {
    await sendMail({ businessId: business.id, to: owner.email, replyTo: client.email ?? undefined, subject: `Payment to check: ${client.name}, ${amount}`, html, text });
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

function emailVars(data: BookingWithRelations, tz: string, t: T): EmailVars {
  return {
    name: data.client.name,
    service: data.service.name,
    business: data.business.name,
    date: t.date(data.booking.startAt, tz),
    time: t.time(data.booking.startAt, tz),
    staff: data.hosts.length ? t.list(data.hosts.map((h) => h.name)) : data.business.name,
    link: manageUrl(data.business, data.booking),
  };
}

/** Where clients' replies go: the business, not the shared sending address. */
const ownerEmail = async (ownerId: string) =>
  (await db.query.users.findFirst({ where: eq(users.id, ownerId), columns: { email: true } }))?.email;

/** Marks automatic emails as done; returns false if another run got there first. */
export async function claimSend(bookingId: string, kinds: string[]): Promise<boolean> {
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
        isNull(businesses.suspendedAt),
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
    const t = emailWords(data.business, data.booking.language);
    const vars = emailVars(data, tz, t);
    const { html, text } = layout(
      t("Reminder: {service} with {business}", vars),
      whenRows(data, tz, await payWay(data), t),
      { label: t("View, change or cancel"), url: manageUrl(data.business, data.booking) },
      t("Can't make it? Please cancel or change your time so someone else can book it."),
      send.message ? renderEmail(send.message, vars) : null,
      { t, badge: { label: t("Reminder"), tone: "info" }, business: data.business }
    );
    try {
      const replyTo = await ownerEmail(data.business.ownerId);
      await sendMail({ businessId: data.business.id,
        toClient: true,
        to: data.client.email,
        replyTo,
        subject: send.subject
          ? renderEmail(send.subject, vars)
          : t("Reminder: {service}, {date} {time}", vars),
        html,
        text,
      });
      sent++;
      await sendGuestEmails(data, "reminder", replyTo);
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

const REVIEW_KEY = "review";

/** The booking's client wasn't asked by this business in the last months, and left no review in the last year. */
function notAskedLately(now: Date) {
  const since = (days: number) => sql`${new Date(now.getTime() - days * 86_400_000).toISOString()}::timestamptz`;
  return sql`not exists (
    select 1 from ${bookingEmailSends} s join ${bookings} b on b.id = s.booking_id
    where b.client_id = ${bookings.clientId} and s.kind = ${REVIEW_KEY} and s.sent_at > ${since(ASK_AGAIN_DAYS)}
  ) and not exists (
    select 1 from ${reviews} r join ${bookings} b on b.id = r.booking_id
    where b.client_id = ${bookings.clientId} and r.created_at > ${since(REVIEWED_DAYS)}
  )`;
}

/** Takes this visit as the one to ask about, when the business asks and it's this client's turn. */
async function claimReviewAsk({ business, booking }: BookingWithRelations, now: Date): Promise<boolean> {
  if (!reviewSettings(business)?.ask || !canReview(business, booking, now)) return false;
  const [turn] = await db.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.id, booking.id), notAskedLately(now)));
  return !!turn && claimSend(booking.id, [REVIEW_KEY]);
}

const reviewButton = (data: BookingWithRelations, t: T) => ({ label: t("Leave a review"), url: `${manageUrl(data.business, data.booking)}#review` });

/** Pro: asks clients how it was, within a day of their visit. With a follow-up email on, that one asks instead. */
async function sendReviewRequests(now: Date): Promise<number> {
  const due = await db
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .where(
      and(
        isNull(businesses.suspendedAt),
        sql`(${businesses.reviews}->>'ask')::boolean`,
        isNull(businesses.followUpEmail),
        eq(bookings.status, "confirmed"),
        ne(bookings.attendance, "no_show"),
        ne(bookings.source, "imported"),
        isNotNull(clients.email),
        lte(bookings.endAt, now),
        gt(bookings.endAt, new Date(now.getTime() - 3 * 86_400_000)),
        notAskedLately(now),
      ),
    )
    .orderBy(desc(bookings.endAt))
    .limit(200);
  let sent = 0;
  for (const { id } of due) {
    const data = await getBookingById(id);
    if (!data?.client.email || !(await claimReviewAsk(data, now))) continue;
    const { booking, business, service, client } = data;
    const tz = booking.inviteeTimezone ?? business.timezone;
    const t = emailWords(business, booking.language);
    const title = t("How was your visit to {name}?", { name: business.name });
    const { html, text } = layout(
      title,
      [["Your visit", `${service.name}${t.comma}${t.date(booking.startAt, tz)}`, t("Your visit")]],
      reviewButton(data, t),
      t("It takes a minute: choose the stars, and add a few words if you like."),
      t("Hi {name}, thanks for coming. Would you tell others how it was?", { name: client.name.split(" ")[0] }),
      { t, badge: { label: t("Your opinion"), tone: "info" }, business },
    );
    try {
      await sendMail({ businessId: business.id, toClient: true, to: data.client.email, replyTo: await ownerEmail(business.ownerId), subject: title, html, text });
      sent++;
      await recordBookingEvent(booking, "messaging.review_request", { type: "worker", id: "reminders" }, { transport: mailTransportName() });
    } catch (err) {
      await db.delete(bookingEmailSends).where(and(eq(bookingEmailSends.bookingId, id), eq(bookingEmailSends.kind, REVIEW_KEY)));
      console.error("[email] review request failed", id, err);
    }
  }
  return sent;
}

/** A client left a review: the owner hears what they said. */
export async function sendNewReviewEmail(data: BookingWithRelations, review: Review): Promise<void> {
  const { booking, business, service, staff } = data;
  const to = await ownerEmail(business.ownerId);
  if (!to) return;
  const { html, text } = layout(
    `${starText(review.rating)} from ${review.name}`,
    [["Visit", `${service.name}${staff ? ` with ${staff.name}` : ""}, ${formatDate(booking.startAt, business.timezone)}`], ["Booking", `#${booking.code}`]],
    { label: review.status === "new" ? "Check it and reply" : "Reply to it", url: siteUrl("/app/reviews") },
    review.status === "new" ? "It isn't on your booking page yet. It shows once you've checked it." : "It's on your booking page now. A short reply shows others that you care.",
    review.body || "They gave stars without writing anything.",
    { badge: { label: "New review", tone: review.rating >= 4 ? "good" : "info" } },
  );
  await sendMail({ businessId: business.id, to, subject: `New review: ${starText(review.rating)} from ${review.name}`, html, text });
}

/** The owner answered a review: its writer gets the answer. */
export async function sendReviewReplyEmail(data: BookingWithRelations, review: Review): Promise<void> {
  const { booking, business, service, client } = data;
  if (!client.email || !review.reply) return;
  const t = emailWords(business, booking.language);
  const title = t("{name} replied to your review", { name: business.name });
  const { html, text } = layout(
    title,
    [
      ["Your review", [starText(review.rating), review.body].filter(Boolean).join(" "), t("Your review")],
      ["Your visit", `${service.name}${t.comma}${t.date(booking.startAt, booking.inviteeTimezone ?? business.timezone)}`, t("Your visit")],
    ],
    { label: t("See your review"), url: reviewButton(data, t).url },
    t("Thanks again for booking with {name}.", { name: business.name }),
    review.reply,
    { t, badge: { label: t("Reply"), tone: "info" }, business },
  );
  await sendMail({ businessId: business.id, toClient: true, to: client.email, replyTo: await ownerEmail(business.ownerId), subject: title, html, text });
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
        isNull(businesses.suspendedAt),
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
    const t = emailWords(data.business, data.booking.language);
    const vars = emailVars(data, tz, t);
    const title = t("Thank you from {name}", { name: data.business.name });
    const message = renderEmail(f.message || t("Thanks for visiting [business], [name]. We hope to see you again soon."), vars);
    // One email is enough: it asks for the review too.
    const ask = await claimReviewAsk(data, now);
    const again = { label: t("Book again"), url: bookingPageUrl(data.business) };
    const { html, text } = layout(
      title,
      [["Your visit", `${data.service.name}${t.comma}${t.date(data.booking.startAt, tz)}`, t("Your visit")]],
      ask ? reviewButton(data, t) : again,
      ask ? t("Tell others how it was: choose the stars, and add a few words if you like.") : t("Thanks again for booking with {name}.", { name: data.business.name }),
      message,
      { t, badge: { label: t("Thank you"), tone: "info" }, noteLink: ask ? again : undefined, business: data.business }
    );
    try {
      const replyTo = await ownerEmail(data.business.ownerId);
      await sendMail({ businessId: data.business.id, toClient: true, to: data.client.email, replyTo, subject: f.subject ? renderEmail(f.subject, vars) : title, html, text });
      sent++;
      await recordBookingEvent(data.booking, "messaging.follow_up_email", { type: "worker", id: "reminders" }, { transport: mailTransportName() });
    } catch (err) {
      await db.delete(bookingEmailSends).where(and(eq(bookingEmailSends.bookingId, id), inArray(bookingEmailSends.kind, [FOLLOW_UP_KEY, ...(ask ? [REVIEW_KEY] : [])])));
      console.error("[email] follow-up failed", id, err);
    }
  }
  return sent;
}

/** Automatic emails: reminders before bookings, follow-ups and review requests after, and confirmations that didn't go out. */
export async function sendDueReminders(now = new Date()): Promise<{ reminders: number; followUps: number; reviewRequests: number; confirmations: number }> {
  const reminders = await sendReminderEmails(now);
  const followUps = await sendFollowUpEmails(now);
  const reviewRequests = await sendReviewRequests(now);
  // Retry confirmations that didn't go out (best-effort sends can be cut short).
  const unsent = await db
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .where(
      and(
        isNull(businesses.suspendedAt),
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
    metadata: { reminders, followUps, reviewRequests, confirmations, retried: unsent.length, transport: mailTransportName() },
  });
  return { reminders, followUps, reviewRequests, confirmations };
}

/**
 * A short, safe description of a failed send, for staff: the SMTP error code and
 * the mail server's reply (e.g. "EAUTH 535 Authentication failed"), with any email
 * addresses taken out.
 */
export function describeMailError(err: unknown): { code: string; detail: string } {
  const e = (err ?? {}) as { code?: string; responseCode?: number; response?: string; message?: string };
  const code = [e.code, e.responseCode].filter(Boolean).join(" ") || "error";
  const detail = String(e.response || e.message || err)
    .replace(/[^\s<>"']+@[^\s<>"']+/g, "[address]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  return { code, detail };
}
