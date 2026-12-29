"use server";

import { hasPro } from "@/lib/access";
import { addAnswer, readAnswers } from "@/lib/booking-answers";
import { googleTag, SCRIPTED, type Conversion } from "@/lib/after-booking";
import { discountedPrice } from "@/lib/booking-options";
import { cleanGiftCode } from "@/lib/gift-cards";
import { bookingTotal } from "@/lib/booking-price";
import { currencyDigits } from "@/lib/money";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { isTimeZone } from "@/lib/countries";
import { examplePhone, normalizePhone } from "@/lib/phone";
import { db } from "@/db";
import type { Booking } from "@/db/schema";
import { BookingError, createOnlineBooking } from "@/server/bookings";
import { parseGuestEmails } from "@/lib/guests";
import { afterBookingSaved } from "@/server/booking-hooks";
import { notifyBooking } from "@/server/notifications";
import { kickDispatch, scheduleForConfirmed } from "@/server/message-jobs";
import { offeredLanguage } from "@/server/page-language";
import { cardToSpend } from "@/server/gift-money";
import { getBusinessBySlug, resolveBookingTarget } from "@/server/public";

export type BookState =
  | { error?: string; slotTaken?: boolean; booked?: undefined }
  /** Made: the client's own page, and what to tell the business's tags first (Pro). */
  | { error?: undefined; slotTaken?: undefined; booked: { to: string; conversion: Conversion | null } }
  | undefined;

const schema = z.object({
  business: z.string().optional(),
  service: z.string().optional(),
  link: z.string().optional(),
  pack: z.string().min(8).max(100).optional(),
  member: z.string().max(64).optional(),
  count: z.coerce.number().int().min(1).max(4).default(1),
  coupon: z.string().trim().max(30).optional(),
  start: z.iso.datetime(),
  staffId: z.string().optional(),
  inviteeTimezone: z.string().optional(),
  language: z.string().max(10).optional(),
  name: z.string().trim().min(2, "Please enter your name.").max(80).optional(),
  phone: z.string().trim().optional(),
  email: z.union([z.literal(""), z.email("Please check your email address.")]).optional(),
  notes: z.string().trim().max(500).optional(),
  durationMinutes: z.coerce.number().int().min(5).max(720).optional(),
  extras: z.string().max(400).optional(),
  guests: z.string().max(3000).optional(),
  gift: z.string().trim().max(60).optional(),
  /** What the page said the gift card pays. */
  giftCredit: z.coerce.number().int().min(0).default(0),
});

export async function bookSlot(_: BookState, fd: FormData): Promise<BookState> {
  const parsed = schema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const data = parsed.data;

  if (!data.pack && !data.name) return { error: "Please enter your name." };
  const target = await resolveBookingTarget({ business: data.business, service: data.service, link: data.link, pack: data.pack, member: data.member });
  if (!target) {
    if (data.pack) return { error: "No sessions available. Return to your package to check the balance." };
    if (data.member) return { error: "This member link is no longer active. Contact the business." };
    return { error: data.link ? "This link has already been used." : "This service is no longer available." };
  }
  const { business, service, link, member } = target;

  // Contact details: which ones are required depends on how the business reaches clients.
  const phone = data.phone ? normalizePhone(data.phone, business.country) : null;
  if (data.phone && !phone) {
    const ex = examplePhone(business.country);
    return { error: ex ? `Please enter a valid mobile number, like ${ex}, or start with + and your country code.` : "Please enter a valid mobile number, or start with + and your country code." };
  }
  // A member's perks follow their own email.
  const email = member?.email ?? (data.email?.toLowerCase() || null);
  if (!data.pack && business.contactMode !== "email" && !phone) return { error: "Please enter your WhatsApp number." };
  if (!data.pack && business.contactMode !== "whatsapp" && !email) return { error: "Please enter your email address." };

  // The service's own questions.
  const read = readAnswers(service.questions ?? [], fd, business.country);
  if ("error" in read) return { error: read.error };
  const { answers } = read;
  if (data.notes) addAnswer(answers, "Notes", data.notes);
  const guestEmails = data.pack ? [] : parseGuestEmails(data.guests ?? "", email);
  if (!Array.isArray(guestEmails)) return { error: guestEmails.error };

  let visits: Booking[];
  try {
    if (fd.has("reminderConsent") && !phone) return { error: "Add your WhatsApp number for reminders." };
    visits = await createOnlineBooking({
      count: data.count, coupon: data.coupon, reminderConsent: fd.get("reminderConsent") === "on",
      business,
      service,
      startIso: data.start,
      staffId: data.staffId || null,
      packageToken: data.pack,
      client: { name: data.name ?? "", phone, email },
      answers: Object.keys(answers).length ? answers : undefined,
      inviteeTimezone: data.inviteeTimezone && isTimeZone(data.inviteeTimezone) ? data.inviteeTimezone : null,
      language: data.language ? offeredLanguage(business, data.language) : null,
      singleUseLinkId: link?.id ?? null,
      whatsappOptIn: business.clinicQueueEnabled && fd.get("whatsappOptIn") === "on",
      durationMinutes: data.pack ? undefined : data.durationMinutes,
      extras: data.extras,
      guestEmails,
      member,
      gift: data.gift && !data.pack ? { code: data.gift, credit: data.giftCredit } : null,
    });
    // Sent after the response; the reminders job retries any that don't go out.
    after(async () => {
      await notifyBooking(visits[0].id, visits[0].status === "pending_approval" ? "requested" : "booked");
      for (const booking of visits) {
        await afterBookingSaved(booking.id);
        if (booking.queueTicket && booking.whatsappOptIn) {
          await scheduleForConfirmed(booking.id);
          await kickDispatch(booking.businessId, true);
        }
      }
    });
  } catch (err) {
    if (err instanceof BookingError) return { error: err.message, slotTaken: err.code === "slot_taken" };
    throw err;
  }
  const [first] = visits;
  const to = `/b/${first.manageToken}?new=1`;
  if (!fd.has(SCRIPTED)) redirect(to);
  return {
    booked: {
      to,
      conversion: hasPro(business)
        ? {
            id: String(first.code),
            value: (bookingTotal(first, service) * visits.length) / 10 ** currencyDigits(business.currency),
            currency: business.currency,
            service: service.name,
            sendTo: business.gaMeasurementId ? googleTag(business.gaMeasurementId).sendTo : null,
          }
        : null,
    },
  };
}

/** What's on a gift card, for someone who has its code. */
export async function checkGiftCard(slug: string, code: string): Promise<{ balance: number } | { error: string }> {
  const business = typeof slug === "string" && typeof code === "string" ? await getBusinessBySlug(slug) : null;
  if (!business) return { error: "This page isn’t available any more." };
  const card = await cardToSpend(db, business, cleanGiftCode(code));
  return "error" in card ? card : { balance: card.balanceMinor };
}

export async function checkCoupon(slug: string, service: string, link: string | null, code: string) {
  if (typeof code !== "string" || code.length > 30) return null;
  const target = await resolveBookingTarget({ business: slug, service, link });
  return target && hasPro(target.business) ? discountedPrice(target.service, code) : null;
}
