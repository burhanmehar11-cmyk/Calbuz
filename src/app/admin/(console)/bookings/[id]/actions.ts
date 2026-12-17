"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sendReminderNow } from "@/server/message-jobs";
import { requireStaffAction } from "@/server/staff";

export type ReminderState = { error?: string; ok?: string } | undefined;

const REASONS: Record<string, string> = {
  booking_missing: "That booking is gone.",
  cancelled: "The booking is cancelled.",
  not_confirmed: "The booking isn't confirmed yet.",
  stale: "The appointment has already started.",
  no_phone: "The client has no phone number.",
  no_consent: "The client didn't agree to WhatsApp messages, so CalBuz can't message them.",
  opted_out: "The client replied STOP, so CalBuz can't message them.",
  sent_recently: "A reminder was sent in the last 10 minutes. Wait before sending another.",
  sender_not_configured: "WhatsApp isn't set up: WHATSAPP_TOKEN or WHATSAPP_PHONE_NUMBER_ID is missing in Vercel.",
};

/** Staff send the booking's WhatsApp reminder now, outside the automatic schedule. */
export async function sendWhatsappReminder(bookingId: string): Promise<ReminderState> {
  const ctx = await requireStaffAction("support.reply", "admin.booking.whatsapp_reminder");
  if (!z.uuid().safeParse(bookingId).success) return { error: "That booking is gone." };
  const result = await sendReminderNow(bookingId, ctx.user.id);
  revalidatePath(`/admin/bookings/${bookingId}`);
  if (result.ok) return { ok: "WhatsApp reminder sent." };
  const known = REASONS[result.reason];
  if (known) return { error: known };
  return { error: `WhatsApp didn't accept it (${result.reason})${result.detail ? `: ${result.detail}` : "."}` };
}
