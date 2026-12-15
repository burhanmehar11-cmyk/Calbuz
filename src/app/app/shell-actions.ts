"use server";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireBusiness, requireUser } from "@/server/auth";
import { markAllRead } from "@/server/notifications";

/** The bell was opened: everything in it has been seen. */
export async function markNotificationsRead(): Promise<void> {
  const { business } = await requireBusiness();
  await markAllRead(business.id);
}

/** The dashboard tour was finished or skipped: don't show it again on any device. */
export async function finishTour(): Promise<void> {
  const user = await requireUser();
  await db.update(users).set({ tourDoneAt: new Date() }).where(eq(users.id, user.id));
}

/** "Take the tour" from the help menu: show it again. */
export async function restartTour(): Promise<void> {
  const user = await requireUser();
  await db.update(users).set({ tourDoneAt: null }).where(eq(users.id, user.id));
}
