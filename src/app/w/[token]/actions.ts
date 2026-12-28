"use server";

import { refresh } from "next/cache";
import { closeRequest } from "@/server/waitlist";

export async function leaveWaitlist(token: string) {
  if (typeof token !== "string") return;
  await closeRequest({ token }, "left");
  refresh();
}
