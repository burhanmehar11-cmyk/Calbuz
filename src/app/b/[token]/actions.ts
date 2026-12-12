"use server";

import { after } from "next/server";
import { refresh } from "next/cache";
import { cancelByClient } from "@/server/bookings";
import { afterLineChange, setPatientWhatsapp } from "@/server/message-jobs";
import { afterBookingCancelled } from "@/server/booking-hooks";
import { sendPaymentClaimEmail } from "@/server/email";
import { submitClaim } from "@/server/payments/manual";

export async function cancelBooking(token: string) {
  const row = await cancelByClient(token);
  if (row?.queueDate) after(() => afterLineChange(row));
  if (row) after(() => afterBookingCancelled(row.id));
  refresh();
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
  after(() => sendPaymentClaimEmail(result.claimId));
  refresh();
  return {};
}
