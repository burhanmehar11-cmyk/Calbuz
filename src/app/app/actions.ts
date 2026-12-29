"use server";
import { screenIdentity } from "@/server/workspace-safety";

import { meetHosts } from "@/server/availability";
import { hasPro, hasTeam, canOffer, staffLimit, PACKAGE_LIMIT, upgradeUrl } from "@/lib/access";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { and, eq, isNull, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { NOTICE_CHOICES } from "@/lib/booking-policy";
import { bookingTotal, isDeposit } from "@/lib/booking-price";
import { cleanQuestions } from "@/lib/booking-questions";
import { cleanExtras, extrasPrice } from "@/lib/extras";
import { normalizeRedirectUrl } from "@/lib/after-booking";
import { MEET_LINK, TEAMS_LINK } from "@/lib/meetings";
import { db } from "@/db";
import {
  bookings,
  businesses,
  dateOverrides,
  holidays,
  languageEnum,
  messageTemplates,
  serviceRooms,
  serviceStaff,
  services,
  singleUseLinks,
  staff,
  templateKeyEnum,
  contactModeEnum,
  weeklyHours,
  type ServiceExtra,
} from "@/db/schema";
import { MAX_MONEY, parseMoneyToMinor } from "@/lib/money";
import { taxFor, withTax } from "@/lib/tax";
import { readNeeds } from "@/lib/rooms";
import { countryInfo, isCurrency, isTimeZone } from "@/lib/countries";
import { examplePhone, normalizePhone } from "@/lib/phone";
import { slugify } from "@/lib/slug";
import { isDateKey, parseTimeToMinutes, zonedToUtc } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { decideClaim } from "@/server/payments/manual";
import { recordEventSafe } from "@/server/activity";
import { payByGiftCard, takeGiftCardOff } from "@/server/gift-cards";
import { invoiceLater } from "@/server/invoices";
import { BookingError, cancelByOwner, createFrontDeskBooking, recordBookingEvent } from "@/server/bookings";
import { after } from "next/server";
import { afterOwnerCancelled, afterBookingSaved } from "@/server/booking-hooks";
import { afterLineChange, kickDispatch, scheduleForConfirmed } from "@/server/message-jobs";
import { issueTicket, recordQueueEvent, touchLineOf } from "@/server/queue";
import { needsOf, ownRooms } from "@/server/rooms";
import { uniqueStaffSlug } from "@/server/staff-slugs";
import { checkWaitlistSafe, gotBooking } from "@/server/waitlist";

export type ActionState = { error?: string; ok?: string } | undefined;

function phoneError(country: string, what = "mobile number") {
  const ex = examplePhone(country);
  return `Please enter a valid ${what}${ex ? `, like ${ex}` : ""}.`;
}

/** Hours, days off, services or people changed: someone on the waiting list may have a time now. */
const timesChanged = (businessId: string) => after(() => checkWaitlistSafe(businessId));

async function ownedBooking(bookingId: string) {
  const { business } = await requireBusiness();
  const booking = await db.query.bookings.findFirst({
    where: and(eq(bookings.id, bookingId), eq(bookings.businessId, business.id)),
  });
  if (!booking) throw new Error("Booking not found");
  return { business, booking };
}

/* ---------- Bookings ---------- */

export async function setAttendance(bookingId: string, attendance: "unknown" | "arrived" | "late" | "no_show") {
  const { business, booking } = await ownedBooking(bookingId);
  await db.update(bookings).set({ attendance }).where(eq(bookings.id, booking.id));
  await recordBookingEvent(booking, "booking.attendance_marked", { type: "user", id: business.ownerId }, { attendance });
  refresh();
}

/** Someone else did a visit than planned: whose visit it was, for reports and commission. A class moves as a whole. */
export async function setDoneBy(bookingId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const { user, business } = await requireBusiness();
  if (!hasTeam(business)) return { error: "This comes with Team." };
  const staffId = String(fd.get("staffId") ?? "") || null;
  if (!z.uuid().safeParse(bookingId).success || (staffId && !z.uuid().safeParse(staffId).success)) return { error: "This booking wasn’t found." };
  const [found, person] = await Promise.all([
    db
      .select({ booking: bookings, kind: services.kind, together: sql<boolean>`exists (select 1 from booking_hosts h where h.booking_id = ${bookings.id})` })
      .from(bookings).innerJoin(services, eq(services.id, bookings.serviceId))
      .where(and(eq(bookings.id, bookingId), eq(bookings.businessId, business.id))),
    staffId ? db.query.staff.findFirst({ where: and(eq(staff.id, staffId), eq(staff.businessId, business.id)), columns: { name: true } }) : null,
  ]);
  const row = found[0];
  if (!row) return { error: "This booking wasn’t found." };
  if (staffId && !person) return { error: "This person isn’t on your team." };
  const { booking } = row;
  if (row.together) return { error: "Several people did this visit together, so it can’t be changed." };
  if (booking.status !== "confirmed" || booking.startAt > new Date()) return { error: "You can change this once the visit has started." };
  if (booking.staffId !== staffId) {
    const shared = row.kind === "group" || booking.source === "poll";
    await db.update(bookings).set({ staffId }).where(
      shared
        ? and(
            eq(bookings.businessId, business.id), eq(bookings.serviceId, booking.serviceId), eq(bookings.startAt, booking.startAt), eq(bookings.status, "confirmed"),
            booking.staffId ? eq(bookings.staffId, booking.staffId) : isNull(bookings.staffId),
          )
        : eq(bookings.id, booking.id),
    );
    await recordBookingEvent(booking, "booking.done_by", { type: "user", id: user.id }, { from_staff: booking.staffId, to_staff: staffId, whole_class: shared });
  }
  refresh();
  return { ok: person ? `Saved: ${person.name} did this visit.` : "Saved." };
}

/** Marks money received: the deposit, or the full amount (e.g. cash on arrival). */
export async function recordPayment(bookingId: string, kind: "deposit" | "full") {
  const { business, booking } = await ownedBooking(bookingId);
  const service = await db.query.services.findFirst({ where: eq(services.id, booking.serviceId) });
  if (!service || !hasPro(business) || booking.packageRootId || booking.paymentStatus === "none") return;
  if (kind === "deposit") {
    await db
      .update(bookings)
      // A booking that asked for the full price up front is paid, not "deposit paid".
      .set({
        paymentStatus: isDeposit(booking, service) ? "deposit_paid" : "paid",
        amountPaidMinor: Math.max(booking.amountPaidMinor, booking.amountDueMinor),
      })
      .where(eq(bookings.id, booking.id));
  } else {
    await db
      .update(bookings)
      .set({ paymentStatus: "paid", amountPaidMinor: bookingTotal(booking, service) })
      .where(eq(bookings.id, booking.id));
  }
  // Money the host received from their client: host revenue, never CalBuz revenue.
  await recordBookingEvent(booking, "booking.payment_recorded", { type: "user", id: business.ownerId }, { kind, currency: business.currency });
  invoiceLater(booking.id);
  refresh();
}

/** Pays for a booking with a client's gift card. Cards keep working on Free: people paid for them. */
export async function payWithGiftCard(bookingId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const { user, business } = await requireBusiness();
  if (!z.uuid().safeParse(bookingId).success) return { error: "This booking wasn’t found." };
  const result = await payByGiftCard(business, user.id, bookingId, String(fd.get("code") ?? ""));
  if (result && "ok" in result) invoiceLater(bookingId);
  refresh();
  return result;
}

export async function takeOffGiftCard(bookingId: string) {
  const { user, business } = await requireBusiness();
  if (!z.uuid().safeParse(bookingId).success) return;
  await takeGiftCardOff(business, user.id, bookingId);
  refresh();
}

/** The owner checked their account: the client's "I've paid" is confirmed or not received. */
export async function decidePaymentClaim(claimId: string, decision: "confirmed" | "rejected") {
  const { business } = await requireBusiness();
  if (!z.uuid().safeParse(claimId).success) return;
  await decideClaim(business.id, claimId, decision, business.ownerId);
  refresh();
}

export async function approveBooking(bookingId: string) {
  const { business, booking } = await ownedBooking(bookingId);
  const service = await db.query.services.findFirst({ where: eq(services.id, booking.serviceId) });
  // Confirmed requests join the clinic queue now, not before.
  const approved = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(bookings)
      // Cleared so the client gets a "You're booked" email after their request email.
      .set({ status: "confirmed", confirmationEmailAt: null })
      .where(and(eq(bookings.id, booking.id), eq(bookings.status, "pending_approval")))
      .returning();
    return row && service ? issueTicket(tx, row, business, service) : row;
  });
  if (!approved) return refresh();
  await recordBookingEvent(approved, "booking.approved", { type: "user", id: business.ownerId });
  after(() => afterBookingSaved(approved.id));
  if (approved.queueTicket) {
    await recordQueueEvent(approved, "queue.ticket_issued", business.ownerId, { ticket: approved.queueTicket, source: "approval" });
    if (approved.whatsappOptIn) {
      after(async () => {
        await scheduleForConfirmed(approved.id);
        await kickDispatch(business.id, true);
      });
    }
  }
  refresh();
}

export async function cancelOwnedBooking(bookingId: string) {
  const { business } = await requireBusiness();
  if (!z.uuid().safeParse(bookingId).success) return;
  const booking = await cancelByOwner(business, bookingId);
  if (booking) {
    await recordBookingEvent({ ...booking, status: "cancelled" }, "booking.cancelled", { type: "user", id: business.ownerId }, {
      by: "host",
      was_pending: booking.status === "pending_approval",
    });
    await touchLineOf(booking);
    if (booking.queueDate) after(() => afterLineChange(booking));
    after(() => afterOwnerCancelled(booking.id));
  }
  refresh();
}

export async function markClientConfirmed(bookingId: string, confirmed: boolean) {
  const { booking } = await ownedBooking(bookingId);
  await db
    .update(bookings)
    .set({ clientConfirmedAt: confirmed ? new Date() : null })
    .where(eq(bookings.id, booking.id));
  refresh();
}

const walkInSchema = z.object({
  name: z.string().trim().min(2, "Please enter the client's name."),
  phone: z.string().trim().optional(),
  email: z.union([z.literal(""), z.email("Please check the email address.")]).optional(),
  serviceId: z.uuid("Please pick a service."),
  staffId: z.union([z.literal(""), z.uuid()]).optional(),
  date: z.string().refine(isDateKey, "Please pick a date."),
  time: z.string().min(1, "Please pick a time."),
  source: z.enum(["walk_in", "phone"]),
  notes: z.string().trim().max(500).optional(),
  extras: z.string().max(400).optional(),
  whatsappOptIn: z.literal("on").optional(),
  /** The waiting list request this booking is for. */
  waiting: z.union([z.literal(""), z.uuid()]).optional(),
});

export async function createWalkIn(_: ActionState, fd: FormData): Promise<ActionState> {
  const { business } = await requireBusiness();
  if (!hasTeam(business)) return { error: "Front desk bookings require Team." };
  const parsed = walkInSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const data = parsed.data;
  const phone = data.phone ? normalizePhone(data.phone, business.country) : null;
  if (data.phone && !phone) return { error: phoneError(business.country) };
  const email = data.email?.toLowerCase() || null;
  if (!phone && !email) return { error: "Please enter the client's phone number or email." };
  const minutes = parseTimeToMinutes(data.time);
  if (minutes === null) return { error: "Please enter a time like 3:30 PM." };
  const service = await db.query.services.findFirst({
    where: and(eq(services.id, data.serviceId), eq(services.businessId, business.id)),
  });
  if (!service) return { error: "Please pick a service." };

  let bookingId: string;
  try {
    const booking = await createFrontDeskBooking({
      business,
      service,
      start: zonedToUtc(data.date, minutes, business.timezone),
      staffId: data.staffId || null,
      client: { name: data.name, phone, email },
      source: data.source,
      notes: data.notes,
      extras: data.extras,
      whatsappOptIn: business.clinicQueueEnabled && data.whatsappOptIn === "on",
    });
    bookingId = booking.id;
    // Off the waiting list whatever day it is: the owner arranged it with them.
    if (data.waiting) await gotBooking(business.id, data.waiting, booking.id);
    // The client's confirmation email (with calendar file), when they gave an address.
    after(() => afterBookingSaved(booking.id));
    if (booking.queueTicket && booking.whatsappOptIn) {
      after(async () => {
        await scheduleForConfirmed(booking.id);
        await kickDispatch(business.id, true);
      });
    }
  } catch (err) {
    if (err instanceof BookingError) return { error: err.message };
    throw err;
  }
  redirect(`/app?date=${data.date}&booked=${bookingId}`);
}

/* ---------- Services ---------- */

const serviceSchema = z.object({
  id: z.union([z.literal(""), z.uuid()]).optional(),
  name: z.string().trim().min(2, "Please name the service.").max(80),
  description: z.string().trim().max(1000).optional(),
  kind: z.enum(["one_on_one", "group", "package"]),
  sessionsCount: z.coerce.number().int().min(2).max(PACKAGE_LIMIT).optional(),
  durationMinutes: z.coerce.number().int().min(5, "Length must be at least 5 minutes.").max(720),
  price: z.string().optional(),
  deposit: z.string().optional(),
  capacity: z.coerce.number().int().min(1).max(500).default(1),
  bufferBeforeMinutes: z.coerce.number().int().min(0).max(240).default(0),
  bufferAfterMinutes: z.coerce.number().int().min(0).max(240).default(0),
  maxPerDay: z.string().optional(),
  maxPerWeek: z.string().optional(),
  minNoticeHours: z.string().optional(),
  bookingWindowDays: z.string().optional(),
  durationOptions: z.string().optional(),
  locationKind: z.enum(["in_person", "google_meet", "zoom", "teams", "phone", "custom"]).default("in_person"),
  locationDetail: z.string().trim().max(200).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#3B35E1"),
  questions: z.string().optional(),
  /** "off", a preset, or "custom" with followUpCustom. */
  followUp: z.string().optional(),
  followUpCustom: z.string().optional(),
});

/** "30, 90" from the service form: extra lengths in minutes, without the main one. */
function parseDurationOptions(raw: string | undefined, main: number): number[] | string {
  const parts = (raw ?? "").split(/[\s,]+/).filter(Boolean);
  const out = new Set<number>();
  for (const part of parts) {
    const n = Number(part);
    if (!Number.isInteger(n) || n < 5 || n > 720) return "Other lengths must be whole minutes from 5 to 720, like 30, 90.";
    if (n !== main) out.add(n);
  }
  if (out.size > 5) return "Offer up to 5 other lengths.";
  return [...out].sort((a, b) => a - b);
}

/** The follow-up interval from the service form: days, null for off, or an error. */
function parseFollowUp(choice: string | undefined, custom: string | undefined): number | null | string {
  if (choice === undefined) return 7;
  if (choice === "off") return null;
  const raw = choice === "custom" ? custom : choice;
  const days = Number(raw);
  if (!Number.isInteger(days) || days < 1 || days > 365) return "Follow-up must be 1 to 365 days, or off.";
  return days;
}

/** What a service says about itself to clients, for the check on names. */
const serviceWords = (description: string | null | undefined, extras: ServiceExtra[]) =>
  [description, ...extras.flatMap((x) => [x.name, x.note])].filter(Boolean).join("\n");

/** Reads an editor's JSON; empty when the form had none. */
function parseList(raw: unknown): unknown {
  if (!raw) return [];
  try {
    return JSON.parse(String(raw));
  } catch {
    return null;
  }
}

export async function saveService(_: ActionState, fd: FormData): Promise<ActionState> {
  const { business } = await requireBusiness();
  const parsed = serviceSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  const extras = cleanExtras(parseList(fd.get("extras")), business.currency, d.kind);
  if (typeof extras === "string") return { error: extras };
  if (!hasPro(business) && extras.length) return { error: "Extras require Pro." };
  const unsafe = await screenIdentity(business, "service", d.name, slugify(d.name), serviceWords(d.description, extras));
  if (unsafe) return unsafe;
  const priceMinor = parseMoneyToMinor(d.price ?? "", business.currency);
  const depositMinor = parseMoneyToMinor(d.deposit ?? "", business.currency);
  if (priceMinor === null || depositMinor === null) return { error: "Please enter prices as numbers, like 25 or 1500." };
  const taxFree = !!business.tax && fd.get("taxFree") === "on";
  const most = priceMinor + extrasPrice(extras.map((x) => ({ ...x, quantity: x.max })));
  if (withTax(most, taxFor(business, { taxFree })).total > MAX_MONEY) return { error: "That price is too high. Please check it for extra zeros." };
  if (!canOffer(business, { ...d, depositMinor })) return { error: "Packages, deposits and Zoom require Pro." };
  if (d.kind === "package" && (!d.sessionsCount || priceMinor <= 0 || depositMinor !== 0)) {
    return { error: "Set the number of sessions and a total package price. Packages use a single full payment." };
  }
  if (d.locationKind === "google_meet") {
    if (d.locationDetail && !MEET_LINK.test(d.locationDetail)) {
      return {error:"Enter a meet.google.com link or leave location details blank for automatic Meet links."};
    }
    if (!d.locationDetail && !(await meetHosts(db, business)).size) {
      return {error:"Connect Google Calendar with adding bookings enabled, or paste a Google Meet link in Location details."};
    }
  }
  if (d.locationKind === "teams") {
    if (d.locationDetail && !TEAMS_LINK.test(d.locationDetail)) {
      return { error: "Enter a Microsoft Teams meeting link or leave location details blank for automatic Teams links." };
    }
    if (!d.locationDetail && !(await meetHosts(db, business, "teams")).size) {
      return { error: "Connect Outlook Calendar with adding bookings enabled, or paste a Teams meeting link in Location details." };
    }
  }
  const redirectUrl = normalizeRedirectUrl(String(fd.get("redirectUrl") ?? ""));
  if (redirectUrl === "invalid") return { error: "Enter a full https:// web address to send clients to after booking." };
  if (redirectUrl && !hasPro(business)) return { error: "Redirect after booking requires Pro." };
  const recurring = fd.get("allowRecurring") === "on";
  const couponCode = String(fd.get("couponCode") ?? "").trim().toUpperCase();
  const couponPercent = Number(fd.get("couponPercent"));
  if (!hasPro(business) && (recurring || couponCode)) return { error: "Weekly bookings and discount codes require Pro." };
  if (recurring && d.kind === "package") return { error: "Packages use individual session credits." };
  if (couponCode && (!/^[A-Z0-9_-]{3,30}$/.test(couponCode) || !Number.isInteger(couponPercent) || couponPercent < 1 || couponPercent > 99 || !priceMinor || depositMinor)) {
    return { error: "Use a 3–30 character code, a 1–99% discount and a price without a deposit." };
  }
  const membersOnly = fd.get("membersOnly") === "on";
  const memberNum = (k: string) => { const v = String(fd.get(k) ?? "").trim(); return v ? Number(v) : null; };
  const memberDiscountPercent = memberNum("memberDiscountPercent");
  const memberFreePerQuarter = memberNum("memberFreePerQuarter");
  if (memberDiscountPercent !== null && (!Number.isInteger(memberDiscountPercent) || memberDiscountPercent < 0 || memberDiscountPercent > 100))
    return { error: "Member discount must be a whole percent from 0 to 100." };
  if (memberFreePerQuarter !== null && (!Number.isInteger(memberFreePerQuarter) || memberFreePerQuarter < 0 || memberFreePerQuarter > 50))
    return { error: "Free member bookings must be 0 to 50 a quarter." };
  if (!hasPro(business) && (membersOnly || memberDiscountPercent || memberFreePerQuarter)) return { error: "Member perks require Pro." };
  const questions = cleanQuestions(parseList(d.questions));
  if (typeof questions === "string") return { error: questions };
  if (depositMinor > priceMinor) return { error: "The deposit can't be more than the price." };
  if (!hasTeam(business) && d.followUp !== undefined) return { error: "Clinic follow-ups require Team." };
  const followUpDays = parseFollowUp(d.followUp, d.followUpCustom);
  if (typeof followUpDays === "string") return { error: followUpDays };
  const maxPerDay = d.maxPerDay ? Number(d.maxPerDay) : null;
  if (maxPerDay !== null && (!Number.isInteger(maxPerDay) || maxPerDay < 1)) {
    return { error: "Daily limit must be a whole number, or empty for no limit." };
  }
  const maxPerWeek = d.maxPerWeek?.trim() ? Number(d.maxPerWeek) : null;
  if (maxPerWeek !== null && (!Number.isInteger(maxPerWeek) || maxPerWeek < 1 || maxPerWeek > 1000)) {
    return { error: "Weekly limit must be a whole number, or empty for no limit." };
  }
  if (maxPerWeek !== null && maxPerDay !== null && maxPerWeek < maxPerDay) {
    return { error: "The weekly limit can't be lower than the daily limit." };
  }
  const noticeHours = d.minNoticeHours?.trim() ? Number(d.minNoticeHours) : null;
  if (noticeHours !== null && (!Number.isFinite(noticeHours) || noticeHours < 0 || noticeHours > 2160)) {
    return { error: "Notice must be 0 to 2160 hours, or empty for your page default." };
  }
  const minNoticeMinutes = noticeHours === null ? null : Math.round(noticeHours * 60);
  const bookingWindowDays = d.bookingWindowDays?.trim() ? Number(d.bookingWindowDays) : null;
  if (bookingWindowDays !== null && (!Number.isInteger(bookingWindowDays) || bookingWindowDays < 1 || bookingWindowDays > 730)) {
    return { error: "Book ahead must be 1 to 730 days, or empty for your page default." };
  }
  if (bookingWindowDays !== null && minNoticeMinutes !== null && minNoticeMinutes >= bookingWindowDays * 1440) {
    return { error: "The notice is longer than how far ahead clients can book." };
  }
  const durationOptions = parseDurationOptions(d.durationOptions, d.durationMinutes);
  if (typeof durationOptions === "string") return { error: durationOptions };
  if (durationOptions.length && !hasPro(business)) return { error: "Extra lengths require Pro." };
  if (durationOptions.length && d.kind !== "one_on_one") return { error: "Extra lengths are for 1:1 services." };

  const values = {
    name: d.name,
    description: d.description || null,
    kind: d.kind,
    ...(hasPro(business)
      ? { redirectUrl, redirectWithDetails: !!redirectUrl && fd.get("redirectWithDetails") === "on" }
      : {}),
    ...(hasPro(business) ? { allowRecurring: recurring, couponCode: couponCode || null, couponPercent: couponCode ? couponPercent : null } : {}),
    ...(hasPro(business) && d.kind !== "package"
      ? { membersOnly, memberDiscountPercent: memberDiscountPercent || null, memberFreePerQuarter: memberFreePerQuarter || null }
      : {}),
    sessionsCount: d.kind === "package" ? d.sessionsCount : null,
    durationMinutes: d.durationMinutes,
    priceMinor,
    // The form only asks while there's a tax.
    ...(business.tax ? { taxFree } : {}),
    depositMinor,
    capacity: d.kind === "group" ? d.capacity : 1,
    bufferBeforeMinutes: d.bufferBeforeMinutes,
    bufferAfterMinutes: d.bufferAfterMinutes,
    maxPerDay,
    maxPerWeek,
    minNoticeMinutes,
    bookingWindowDays,
    ...(hasPro(business) || !durationOptions.length ? { durationOptions: d.kind === "one_on_one" && durationOptions.length ? durationOptions : null } : {}),
    requiresApproval: fd.get("requiresApproval") === "on",
    ...(hasPro(business) ? { waitlist: fd.get("waitlist") === "on", extras: d.kind === "package" ? [] : extras } : {}),
    active: fd.get("active") === "on",
    locationKind: d.locationKind,
    locationDetail: d.locationDetail || null,
    color: d.color,
    questions,
    ...(d.followUp !== undefined ? { followUpDays } : {}),
  };

  const staffIds = fd.getAll("staffIds").map(String);
  if (staffIds.length && !hasTeam(business)) return { error: "Staff assignments require Team." };
  const ownStaff = hasTeam(business)
    ? await db.select({ id: staff.id }).from(staff).where(and(eq(staff.businessId, business.id), eq(staff.active, true)))
    : [];
  const validStaff = [...new Set(staffIds)].filter((id) => ownStaff.some((s) => s.id === id));
  const collective = fd.get("collective") === "on";
  if (collective) {
    if (!hasTeam(business)) return { error: "Collective bookings require Team." };
    if (d.kind !== "one_on_one") return { error: "Collective bookings are for 1:1 services." };
    if (validStaff.length < 2) return { error: "Choose at least two people to host together." };
  }
  if (hasTeam(business)) Object.assign(values, { collective });
  const { needs, wrong } = readNeeds(hasTeam(business) ? (await ownRooms(business.id)).map((r) => ({ ...r, max: r.quantity })) : [], fd);
  if (wrong) return { error: `You have ${wrong.max} of “${wrong.name}”. Enter how many a visit needs, from 1 to ${wrong.max}.` };

  let serviceId: string;
  if (d.id) {
    const existing = await db.query.services.findFirst({
      where: and(eq(services.id, d.id), eq(services.businessId, business.id)),
    });
    if (!existing) return { error: "Service not found." };
    if (!canOffer(business, existing)) return { error: "Restore Pro to edit this service." };
    await db.update(services).set(values).where(eq(services.id, existing.id));
    serviceId = existing.id;
  } else {
    const base = (slugify(d.name) || "service").replace(/^(with|r)$/, "$1-service");
    const taken = new Set(
      (await db.select({ slug: services.slug }).from(services).where(eq(services.businessId, business.id))).map(
        (r) => r.slug,
      ),
    );
    let slug = base;
    for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
    const [row] = await db
      .insert(services)
      .values({ ...values, businessId: business.id, slug, sortOrder: taken.size })
      .returning();
    serviceId = row.id;
  }

  if (hasTeam(business)) await db.delete(serviceStaff).where(eq(serviceStaff.serviceId, serviceId));
  if (validStaff.length > 0 && validStaff.length < ownStaff.length) {
    await db.insert(serviceStaff).values(validStaff.map((staffId) => ({ serviceId, staffId })));
  }
  if (hasTeam(business)) await db.delete(serviceRooms).where(eq(serviceRooms.serviceId, serviceId));
  if (needs.length) await db.insert(serviceRooms).values(needs.map((n) => ({ serviceId, roomId: n.id, needed: n.needed })));
  await recordEventSafe({
    key: d.id ? "service.updated" : "service.created",
    category: "customer",
    businessId: business.id,
    actor: { type: "user", id: business.ownerId },
    target: { type: "service", id: serviceId },
    channel: "web",
    result: "ok",
    metadata: { kind: values.kind, active: values.active ?? true, needs_approval: values.requiresApproval },
  });
  timesChanged(business.id);
  redirect("/app/services");
}

export async function toggleService(serviceId: string, active: boolean) {
  const { business } = await requireBusiness();
  if (active) {
    const service = await db.query.services.findFirst({ where: and(eq(services.id, serviceId), eq(services.businessId, business.id)) });
    if (!service || !canOffer(business, service)) redirect(upgradeUrl());
    if (await screenIdentity(business, "service", service.name, service.slug, serviceWords(service.description, service.extras))) redirect(`/app/services/${service.id}`);
  }
  await db
    .update(services)
    .set({ active })
    .where(and(eq(services.id, serviceId), eq(services.businessId, business.id)));
  await recordEventSafe({
    key: active ? "service.published" : "service.hidden",
    category: "customer",
    businessId: business.id,
    actor: { type: "user", id: business.ownerId },
    target: { type: "service", id: serviceId },
    channel: "web",
    result: "ok",
  });
  if (active) timesChanged(business.id);
  refresh();
}

/** Copies a service (settings, questions and staff) and opens the copy in the editor. */
export async function duplicateService(serviceId: string) {
  const { business } = await requireBusiness();
  const original = await db.query.services.findFirst({
    where: and(eq(services.id, serviceId), eq(services.businessId, business.id)),
  });
  if (!original) throw new Error("Service not found");
  if (!canOffer(business, original)) redirect(upgradeUrl());
  if (await screenIdentity(business, "service", original.name, original.slug, serviceWords(original.description, original.extras))) redirect(`/app/services/${original.id}`);
  const taken = new Set(
    (await db.select({ slug: services.slug }).from(services).where(eq(services.businessId, business.id))).map(
      (r) => r.slug,
    ),
  );
  const base = `${original.slug}-copy`;
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- drop the id and timestamps from the copy
  const { id, createdAt, ...rest } = original;
  const [copy] = await db
    .insert(services)
    .values({ ...rest, name: `${original.name} (copy)`.slice(0, 80), slug, sortOrder: taken.size })
    .returning();
  const staffRows = await db.select().from(serviceStaff).where(eq(serviceStaff.serviceId, original.id));
  if (hasTeam(business) && staffRows.length > 0) {
    await db.insert(serviceStaff).values(staffRows.map((r) => ({ serviceId: copy.id, staffId: r.staffId })));
  }
  const needs = hasTeam(business) ? await needsOf(original.id) : [];
  if (needs.length) await db.insert(serviceRooms).values(needs.map((n) => ({ serviceId: copy.id, ...n })));
  redirect(`/app/services/${copy.id}`);
}

/* ---------- Settings: profile and rules ---------- */

const profileSchema = z.object({
  name: z.string().trim().min(2, "Please enter your business name.").max(80),
  description: z.string().trim().max(500).optional(),
  whatsapp: z.string().trim(),
  address: z.string().trim().max(200).optional(),
  mapsUrl: z.union([z.literal(""), z.url("Please paste a full map link starting with https://")]).optional(),
  paymentInstructions: z.string().trim().max(200).optional(),
  defaultLanguage: z.enum(languageEnum.enumValues),
  country: z.string().trim().toUpperCase(),
  timezone: z.string().refine(isTimeZone, "Please pick a time zone."),
  currency: z.string().trim().toUpperCase().refine(isCurrency, "Please pick a currency."),
  contactMode: z.enum(contactModeEnum.enumValues),
  minNoticeHours: z.coerce.number().min(0).max(24 * 14),
  bookingWindowDays: z.coerce.number().int().min(1).max(365),
  slotIncrementMinutes: z.coerce.number().int().refine((n) => [10, 15, 20, 30, 45, 60].includes(n)),
  fridayBreakStart: z.string(),
  fridayBreakEnd: z.string(),
  cancelNoticeMinutes: z.coerce.number().int().refine((n) => (NOTICE_CHOICES as readonly number[]).includes(n)).optional(),
  rescheduleNoticeMinutes: z.coerce.number().int().refine((n) => (NOTICE_CHOICES as readonly number[]).includes(n)).optional(),
  maxReschedules: z.string().optional(),
  policyText: z.string().trim().max(1000, "Please keep your policy under 1,000 characters.").optional(),
});

export async function saveProfile(_: ActionState, fd: FormData): Promise<ActionState> {
  const { business } = await requireBusiness();
  if (!hasPro(business) && (fd.has("paymentInstructions") || fd.has("allowPayAtVisit"))) return { error: "Payments require Pro." };
  if (!hasTeam(business) && fd.has("clinicQueueEnabled")) return { error: "Clinic queues require Team." };
  const parsed = profileSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const unsafe = (await screenIdentity(business, "workspace", d.name, business.slug))
    ?? (await screenIdentity(business, "description", d.description ?? ""));
  if (unsafe) return unsafe;
  const country = countryInfo(d.country);
  if (!country) return { error: "Please pick your country." };
  const whatsappNumber = d.whatsapp ? normalizePhone(d.whatsapp, country.code) : null;
  if (d.whatsapp && !whatsappNumber) return { error: phoneError(country.code, "WhatsApp number") };
  if (!whatsappNumber && d.contactMode !== "email") {
    return { error: "Add your WhatsApp number, or choose email for client messages." };
  }
  const breakStart = parseTimeToMinutes(d.fridayBreakStart);
  const breakEnd = parseTimeToMinutes(d.fridayBreakEnd);
  if (breakStart === null || breakEnd === null || breakEnd <= breakStart) {
    return { error: "The Friday break must end after it starts." };
  }

  await db
    .update(businesses)
    .set({
      name: d.name,
      description: d.description || null,
      whatsappNumber,
      address: d.address || null,
      mapsUrl: d.mapsUrl || null,
      paymentInstructions: hasPro(business) ? d.paymentInstructions || null : undefined,
      defaultLanguage: d.defaultLanguage,
      country: country.code,
      timezone: d.timezone,
      currency: d.currency,
      contactMode: d.contactMode,
      minNoticeMinutes: Math.round(d.minNoticeHours * 60),
      bookingWindowDays: d.bookingWindowDays,
      slotIncrementMinutes: d.slotIncrementMinutes,
      allowPayAtVisit: hasPro(business) ? fd.get("allowPayAtVisit") === "on" : undefined,
      fridayBreakEnabled: fd.get("fridayBreakEnabled") === "on",
      fridayBreakStart: breakStart,
      fridayBreakEnd: breakEnd,
      clinicQueueEnabled: hasTeam(business) ? fd.get("clinicQueueEnabled") === "on" : undefined,
      ...(fd.has("cancelNoticeMinutes")
        ? {
            clientCanCancel: fd.get("clientCanCancel") === "on",
            clientCanReschedule: fd.get("clientCanReschedule") === "on",
            cancelNoticeMinutes: d.cancelNoticeMinutes ?? 0,
            rescheduleNoticeMinutes: d.rescheduleNoticeMinutes ?? 0,
            maxReschedules: d.maxReschedules && /^\d+$/.test(d.maxReschedules) ? Math.min(Number(d.maxReschedules), 20) : null,
            policyText: d.policyText || null,
          }
        : {}),
    })
    .where(eq(businesses.id, business.id));
  if ((fd.get("clinicQueueEnabled") === "on") !== business.clinicQueueEnabled) {
    await recordEventSafe({
      key: "queue.setting_changed",
      category: "customer",
      businessId: business.id,
      actor: { type: "user", id: business.ownerId },
      channel: "web",
      result: "ok",
      metadata: { enabled: fd.get("clinicQueueEnabled") === "on" },
    });
  }
  timesChanged(business.id);
  refresh();
  return { ok: "Saved." };
}

/* ---------- Settings: hours and holidays ---------- */

export async function saveHours(_: ActionState, fd: FormData): Promise<ActionState> {
  const { business } = await requireBusiness();
  const rows: { weekday: number; startMinute: number; endMinute: number }[] = [];
  for (let weekday = 0; weekday < 7; weekday++) {
    if (fd.get(`open-${weekday}`) !== "on") continue;
    const start = parseTimeToMinutes(String(fd.get(`start-${weekday}`) ?? ""));
    const end = parseTimeToMinutes(String(fd.get(`end-${weekday}`) ?? ""));
    if (start === null || end === null || end <= start) {
      return { error: "Each open day needs a closing time after its opening time." };
    }
    rows.push({ weekday, startMinute: start, endMinute: end });
  }
  await db.transaction(async (tx) => {
    await tx.delete(weeklyHours).where(and(eq(weeklyHours.businessId, business.id), isNull(weeklyHours.staffId)));
    if (rows.length > 0) {
      await tx.insert(weeklyHours).values(rows.map((r) => ({ ...r, businessId: business.id, staffId: null })));
    }
  });
  timesChanged(business.id);
  refresh();
  return { ok: "Hours saved." };
}

export async function setHolidayState(holidayId: string, change: "confirm" | "remove") {
  const { business } = await requireBusiness();
  const where = and(eq(holidays.id, holidayId), eq(holidays.businessId, business.id));
  if (change === "confirm") await db.update(holidays).set({ confirmed: true }).where(where);
  else {
    await db.delete(holidays).where(where);
    timesChanged(business.id);
  }
  refresh();
}

export async function addClosedDate(_: ActionState, fd: FormData): Promise<ActionState> {
  const { business } = await requireBusiness();
  const date = String(fd.get("date") ?? "");
  const name = String(fd.get("name") ?? "").trim() || "Closed";
  if (!isDateKey(date)) return { error: "Please pick a date." };
  await db
    .insert(holidays)
    .values({ businessId: business.id, date, name: name.slice(0, 80), confirmed: true })
    .onConflictDoNothing();
  timesChanged(business.id);
  refresh();
  return { ok: "Added." };
}

export async function addSpecialHours(_: ActionState, fd: FormData): Promise<ActionState> {
  const { business } = await requireBusiness();
  const date = String(fd.get("date") ?? "");
  const start = parseTimeToMinutes(String(fd.get("start") ?? ""));
  const end = parseTimeToMinutes(String(fd.get("end") ?? ""));
  if (!isDateKey(date)) return { error: "Please pick a date." };
  if (start === null || end === null || end <= start) return { error: "Closing time must be after opening time." };
  await db.insert(dateOverrides).values({
    businessId: business.id,
    date,
    closed: false,
    startMinute: start,
    endMinute: end,
    note: String(fd.get("note") ?? "").trim() || null,
  });
  timesChanged(business.id);
  refresh();
  return { ok: "Added." };
}

export async function removeOverride(overrideId: string) {
  const { business } = await requireBusiness();
  await db
    .delete(dateOverrides)
    .where(and(eq(dateOverrides.id, overrideId), eq(dateOverrides.businessId, business.id)));
  timesChanged(business.id);
  refresh();
}

/* ---------- Settings: team ---------- */

export async function addStaff(_: ActionState, fd: FormData): Promise<ActionState> {
  const { business } = await requireBusiness();
  const name = String(fd.get("name") ?? "").trim();
  if (name.length < 2) return { error: "Please enter a name." };
  const phoneRaw = String(fd.get("phone") ?? "").trim();
  const phone = phoneRaw ? normalizePhone(phoneRaw, business.country) : null;
  if (phoneRaw && !phone) return { error: "Please enter a valid number, or leave it empty." };
  if (!hasTeam(business)) return { error: "Staff require Team." };
  const unsafe = await screenIdentity(business, "staff", name);
  if (unsafe) return unsafe;
  const added = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${business.id}))`);
    const existing = await tx.select({ active: staff.active }).from(staff).where(eq(staff.businessId, business.id));
    if (existing.filter((s) => s.active).length >= staffLimit(business)) return false;
    const taken = new Set((await tx.select({ slug: staff.slug }).from(staff).where(eq(staff.businessId, business.id))).map((s) => s.slug).filter((s): s is string => !!s));
    await tx.insert(staff).values({ businessId: business.id, name: name.slice(0, 60), phone, sortOrder: existing.length, slug: uniqueStaffSlug(name, taken) });
    return true;
  });
  if (!added) return { error: `Pause a staff member first. Your plan includes ${staffLimit(business)} active staff.` };
  timesChanged(business.id);
  refresh();
  return { ok: `${name} added.` };
}

export async function setStaffActive(staffId: string, active: boolean) {
  const { business } = await requireBusiness();
  if (!hasTeam(business)) redirect(upgradeUrl("team"));
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${business.id}))`);
    const members = await tx.select({ id: staff.id }).from(staff).where(and(eq(staff.businessId, business.id), eq(staff.active, true)));
    if (active && members.length >= staffLimit(business)) return;
    await tx.update(staff).set({ active, ...(!active ? { portalTokenHash: null, portalRole: null } : {}) }).where(and(eq(staff.id, staffId), eq(staff.businessId, business.id)));
  });
  timesChanged(business.id);
  refresh();
}

/* ---------- Settings: message templates ---------- */

const templateSchema = z.object({
  key: z.enum(templateKeyEnum.enumValues),
  language: z.enum(languageEnum.enumValues),
  body: z.string().trim().max(1000),
});

export async function saveTemplate(_: ActionState, fd: FormData): Promise<ActionState> {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return { error: "Custom messages require Pro." };
  const parsed = templateSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: "Please check the message." };
  const { key, language, body } = parsed.data;
  const where = and(
    eq(messageTemplates.businessId, business.id),
    eq(messageTemplates.key, key),
    eq(messageTemplates.language, language),
  );
  if (!body || fd.get("reset") === "1") {
    await db.delete(messageTemplates).where(where);
    refresh();
    return { ok: "Reset to the default." };
  }
  await db
    .insert(messageTemplates)
    .values({ businessId: business.id, key, language, body })
    .onConflictDoUpdate({
      target: [messageTemplates.businessId, messageTemplates.key, messageTemplates.language],
      set: { body },
    });
  refresh();
  return { ok: "Saved." };
}

/* ---------- Single-use links ---------- */

/** A booking link that works once, for a VIP or a one-off offer. Works for hidden services too. */
export async function createSingleUseLink(serviceId: string, label: string) {
  const { business } = await requireBusiness();
  const service = await db.query.services.findFirst({
    where: and(eq(services.id, serviceId), eq(services.businessId, business.id)),
  });
  if (!service) throw new Error("Service not found");
  if (!canOffer(business, service)) redirect(upgradeUrl());
  const token = randomBytes(9).toString("base64url");
  await db.insert(singleUseLinks).values({
    businessId: business.id,
    serviceId: service.id,
    token,
    label: label.trim().slice(0, 80) || null,
  });
  refresh();
  return token;
}

export async function deleteSingleUseLink(linkId: string) {
  const { business } = await requireBusiness();
  await db
    .delete(singleUseLinks)
    .where(and(eq(singleUseLinks.id, linkId), eq(singleUseLinks.businessId, business.id), isNull(singleUseLinks.usedAt)));
  refresh();
}
