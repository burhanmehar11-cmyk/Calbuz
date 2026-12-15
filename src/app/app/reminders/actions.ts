"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { parseReminderSettings } from "@/lib/email-reminders";
import { requireBusiness } from "@/server/auth";

export async function saveEmailReminders(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const { business } = await requireBusiness();
  const parsed = parseReminderSettings(fd, hasPro(business));
  if ("error" in parsed) return { error: parsed.error };
  await db
    .update(businesses)
    .set({ emailReminders: parsed.reminders, followUpEmail: parsed.followUp })
    .where(eq(businesses.id, business.id));
  refresh();
  return { ok: parsed.reminders.length ? "Saved." : "Saved. Clients won't get email reminders." };
}
