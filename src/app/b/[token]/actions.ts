"use server";

import { after } from "next/server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { cancelByClient, rescheduleByClient } from "@/server/bookings";
import { afterLineChange, setPatientWhatsapp } from "@/server/message-jobs";
import { afterBookingRescheduled, afterClientCancelled, afterPaymentClaim } from "@/server/booking-hooks";
import { submitClaim } from "@/server/payments/manual";
import { invoiceForClient } from "@/server/invoices";
import { notifyBooking } from "@/server/notifications";
import { deleteReview, saveReview } from "@/server/reviews";

export async function cancelBooking(token: string, reason?: string): Promise<{ error?: string }> {
  const result = await cancelByClient(token, typeof reason === "string" ? reason : null);
  if (!result.ok) return { error: result.error };
  const row = result.booking;
  if (row.queueDate) after(() => afterLineChange(row));
  after(() => afterClientCancelled(row.id));
  after(() => notifyBooking(row.id, "cancelled"));
  refresh();
  return {};
}

export async function sendReview(token: string, _: { error?: string } | undefined, fd: FormData): Promise<{ error?: string }> {
  if (typeof token !== "string") return {};
  const result = await saveReview(token, { rating: fd.get("rating"), body: fd.get("body"), name: fd.get("name") });
  if (!result.error) refresh();
  return result;
}

export async function removeReview(token: string) {
  if (typeof token !== "string") return;
  await deleteReview(token);
  refresh();
}

export async function askInvoice(token: string, _: { error?: string; ok?: string } | undefined, fd: FormData): Promise<{ error?: string; ok?: string }> {
  if (typeof token !== "string") return {};
  const result = await invoiceForClient(token, { name: fd.get("name"), details: fd.get("details") });
  if ("ok" in result) refresh();
  return result;
}

export type RescheduleState = { error?: string; slotTaken?: boolean } | undefined;

/** The client picked a new time on /b/[token]/reschedule. */
export async function rescheduleBooking(_: RescheduleState, fd: FormData): Promise<RescheduleState> {
  const token = String(fd.get("token") ?? "");
  const start = String(fd.get("start") ?? "");
  if (!token || !start) return { error: "Please choose a time." };
  const result = await rescheduleByClient(token, {
    startIso: start,
    staffId: String(fd.get("staffId") ?? "") || null,
    reason: String(fd.get("reason") ?? ""),
  });
  if (!result.ok) return { error: result.error, slotTaken: result.slotTaken };
  const id = result.booking.id;
  after(() => afterBookingRescheduled(id));
  after(() => notifyBooking(id, "rescheduled"));
  redirect(`/b/${token}?moved=1`);
}

export async function setWhatsappUpdates(token: string, on: boolean): Promise<{ error?: string }> {
  const result = await setPatientWhatsapp(token, on);
  if (!result.error) refresh();
  return result;
}

/** The client paid the business directly and says so; the owner gets an email to check. */
export async function claimPayment(token: string, fd: FormData): Promise<{ error?: string }> {
  const proof = fd.get("proof");
  const result = await submitClaim(token, {
    methodId: String(fd.get("methodId") ?? ""),
    reference: String(fd.get("reference") ?? ""),
    proof: proof instanceof File && proof.size > 0 ? proof : null,
  });
  if ("error" in result) return { error: result.error };
  after(() => afterPaymentClaim(result.claimId));
  after(() => notifyBooking(result.booking.id, "paid"));
  refresh();
  return {};
}
