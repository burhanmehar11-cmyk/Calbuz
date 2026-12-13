"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { isTimeZone } from "@/lib/countries";
import { examplePhone, normalizePhone } from "@/lib/phone";
import { BookingError, createOnlineBooking } from "@/server/bookings";
import { afterBookingSaved } from "@/server/booking-hooks";
import { kickDispatch, scheduleForConfirmed } from "@/server/message-jobs";
import { resolveBookingTarget } from "@/server/public";

export type BookState = { error?: string; slotTaken?: boolean } | undefined;

const schema = z.object({
  business: z.string().optional(),
  service: z.string().optional(),
  link: z.string().optional(),
  pack: z.string().min(8).max(100).optional(),
  start: z.iso.datetime(),
  staffId: z.string().optional(),
  inviteeTimezone: z.string().optional(),
  name: z.string().trim().min(2, "Please enter your name.").max(80).optional(),
  phone: z.string().trim().optional(),
  email: z.union([z.literal(""), z.email("Please check your email address.")]).optional(),
  notes: z.string().trim().max(500).optional(),
});

export async function bookSlot(_: BookState, fd: FormData): Promise<BookState> {
  const parsed = schema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const data = parsed.data;

  if (!data.pack && !data.name) return { error: "Please enter your name." };
  const target = await resolveBookingTarget({ business: data.business, service: data.service, link: data.link, pack: data.pack });
  if (!target) {
    if (data.pack) return { error: "No sessions available. Return to your package to check the balance." };
    return { error: data.link ? "This link has already been used." : "This service is no longer available." };
  }
  const { business, service, link } = target;

  // Contact details: which ones are required depends on how the business reaches clients.
  const phone = data.phone ? normalizePhone(data.phone, business.country) : null;
  if (data.phone && !phone) {
    const ex = examplePhone(business.country);
    return { error: `Please enter a valid mobile number${ex ? `, like ${ex}` : ""}, or start with + and your country code.` };
  }
  const email = data.email?.toLowerCase() || null;
  if (!data.pack && business.contactMode !== "email" && !phone) return { error: "Please enter your WhatsApp number." };
  if (!data.pack && business.contactMode !== "whatsapp" && !email) return { error: "Please enter your email address." };

  // The service's own questions.
  const answers: Record<string, string> = {};
  for (const q of service.questions ?? []) {
    const value = String(fd.get(`q_${q.id}`) ?? "").trim().slice(0, q.type === "textarea" ? 1000 : 300);
    if (q.required && !value) return { error: `Please answer: ${q.label}` };
    if (value && q.type === "select" && !q.options?.includes(value)) return { error: `Please choose an answer for: ${q.label}` };
    if (value) answers[q.label] = value;
  }
  if (data.notes) answers.Notes = data.notes;

  let token: string;
  try {
    const booking = await createOnlineBooking({
      business,
      service,
      startIso: data.start,
      staffId: data.staffId || null,
      packageToken: data.pack,
      client: { name: data.name ?? "", phone, email },
      answers: Object.keys(answers).length ? answers : undefined,
      inviteeTimezone: data.inviteeTimezone && isTimeZone(data.inviteeTimezone) ? data.inviteeTimezone : null,
      singleUseLinkId: link?.id ?? null,
      whatsappOptIn: business.clinicQueueEnabled && fd.get("whatsappOptIn") === "on",
    });
    token = booking.manageToken;
    // Sent after the response; the reminders job retries any that don't go out.
    after(() => afterBookingSaved(booking.id));
    if (booking.queueTicket && booking.whatsappOptIn) {
      // Ticket message now; the turn alert is queued for later.
      after(async () => {
        await scheduleForConfirmed(booking.id);
        await kickDispatch(booking.businessId, true);
      });
    }
  } catch (err) {
    if (err instanceof BookingError) return { error: err.message, slotTaken: err.code === "slot_taken" };
    throw err;
  }
  redirect(`/b/${token}?new=1`);
}
