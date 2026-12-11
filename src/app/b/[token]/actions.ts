"use server";

import { after } from "next/server";
import { refresh } from "next/cache";
import { cancelByClient } from "@/server/bookings";
import { afterLineChange, setPatientWhatsapp } from "@/server/message-jobs";

export async function cancelBooking(token: string) {
  const row = await cancelByClient(token);
  if (row?.queueDate) after(() => afterLineChange(row));
  refresh();
}

export async function setWhatsappUpdates(token: string, on: boolean): Promise<{ error?: string }> {
  const result = await setPatientWhatsapp(token, on);
  if (!result.error) refresh();
  return result;
}
