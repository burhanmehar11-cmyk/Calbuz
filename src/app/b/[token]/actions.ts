"use server";

import { refresh } from "next/cache";
import { cancelByClient } from "@/server/bookings";

export async function cancelBooking(token: string) {
  await cancelByClient(token);
  refresh();
}
