"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { services } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { recordEventSafe } from "@/server/activity";
import { requireBusiness } from "@/server/auth";
import { checkWaitlistSafe, closeRequest } from "@/server/waitlist";

/** Turns the waiting list on or off for one service, or for all of them. */
export async function setWaitlist(serviceId: string | null, on: boolean) {
  const { user, business } = await requireBusiness();
  if (!hasPro(business) || (serviceId !== null && !z.uuid().safeParse(serviceId).success)) return;
  await db
    .update(services)
    .set({ waitlist: on })
    .where(and(eq(services.businessId, business.id), serviceId ? eq(services.id, serviceId) : undefined));
  await recordEventSafe({
    key: on ? "waitlist.turned_on" : "waitlist.turned_off", category: "customer", businessId: business.id, actor: { type: "user", id: user.id },
    channel: "web", result: "ok", metadata: { all: !serviceId },
  });
  // People who were already on it may have missed something while it was off.
  if (on) after(() => checkWaitlistSafe(business.id));
  refresh();
}

export async function removeFromWaitlist(id: string) {
  const { business } = await requireBusiness();
  if (!z.uuid().safeParse(id).success) return;
  await closeRequest({ id, businessId: business.id }, "removed");
  refresh();
}
