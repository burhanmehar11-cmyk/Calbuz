"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { businesses, type ReviewSettings } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { normalizeRedirectUrl } from "@/lib/after-booking";
import { recordEventSafe } from "@/server/activity";
import { requireBusiness } from "@/server/auth";
import { replyToReview, showReview } from "@/server/reviews";

export type ReviewState = { error?: string; ok?: string } | undefined;

const isId = (id: string) => z.uuid().safeParse(id).success;

/** Turns reviews on with the usual choices, or off. The ones already written are kept either way. */
export async function turnReviews(on: boolean) {
  const { user, business } = await requireBusiness();
  if (!hasPro(business) || !!business.reviews === on) return;
  const reviews: ReviewSettings | null = on ? { checkFirst: false, ask: true, link: null } : null;
  await db.update(businesses).set({ reviews }).where(eq(businesses.id, business.id));
  await recordEventSafe({
    key: on ? "reviews.turned_on" : "reviews.turned_off", category: "customer", businessId: business.id,
    actor: { type: "user", id: user.id }, channel: "web", result: "ok",
  });
  refresh();
}

export async function saveReviewSettings(_: ReviewState, fd: FormData): Promise<ReviewState> {
  const { business } = await requireBusiness();
  if (!hasPro(business) || !business.reviews) return;
  const link = normalizeRedirectUrl(String(fd.get("link") ?? ""));
  if (link === "invalid") return { error: "Enter the whole link to your page, starting with https://." };
  const reviews: ReviewSettings = { checkFirst: fd.get("when") === "checked", ask: fd.get("ask") === "on", link };
  await db.update(businesses).set({ reviews }).where(eq(businesses.id, business.id));
  refresh();
  return { ok: "Saved." };
}

export async function setReviewShown(id: string, shown: boolean) {
  const { user, business } = await requireBusiness();
  if (!hasPro(business) || !isId(id)) return;
  await showReview(business.id, user.id, id, shown);
  refresh();
}

export async function answerReview(id: string, _: ReviewState, fd: FormData): Promise<ReviewState> {
  const { user, business } = await requireBusiness();
  if (!hasPro(business)) return { error: "Reviews come with Pro." };
  if (!isId(id)) return;
  await replyToReview(business.id, user.id, id, fd.get("reply"));
  refresh();
  return { ok: "Saved." };
}
