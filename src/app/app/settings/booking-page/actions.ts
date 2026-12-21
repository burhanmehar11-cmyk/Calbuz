"use server";
import { screenIdentity } from "@/server/workspace-safety";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { planTier } from "@/lib/access";
import { normalizeHex, parseDesign, readableAccent } from "@/lib/booking-design";
import { requireBusiness } from "@/server/auth";

export async function saveDesign(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const { business } = await requireBusiness();
  const tier = planTier(business);
  if (tier === "free") return { error: "Templates and page design are on Pro and Team." };

  const headline = String(fd.get("headline") ?? "").trim().slice(0, 90);
  const unsafe = await screenIdentity(business, "headline", headline);
  if (unsafe) return unsafe;
  const parsed = parseDesign(fd, tier);
  if ("error" in parsed) return parsed;

  const color = normalizeHex(String(fd.get("color") ?? ""));
  if (!color) return { error: "Pick an accent colour." };
  if (!readableAccent(color)) return { error: "That colour is too light for white button text. Pick a darker shade." };

  await db
    .update(businesses)
    .set({
      bookingDesign: parsed.design,
      brandColor: color,
      brandHeadline: headline || null,
    })
    .where(eq(businesses.id, business.id));
  refresh();
  return { ok: "Saved. Your booking page now uses this design." };
}
