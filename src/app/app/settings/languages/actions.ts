"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { isLang } from "@/lib/i18n";
import { recordEventSafe } from "@/server/activity";
import { requireBusiness } from "@/server/auth";

export type LanguagesState = { error?: string; ok?: string } | undefined;

export async function saveLanguages(_: LanguagesState, fd: FormData): Promise<LanguagesState> {
  const { user, business } = await requireBusiness();
  const main = fd.get("main");
  if (!isLang(main)) return { error: "Choose the main language." };
  const pro = hasPro(business);
  // Without Pro the others wait: they're back when the plan is.
  const others = pro
    ? fd.getAll("more")
    : ((await db.select({ all: businesses.pageLanguages }).from(businesses).where(eq(businesses.id, business.id)))[0]?.all ?? []).slice(1);
  const pageLanguages = [main, ...new Set(others.filter(isLang))].filter((l, i) => !i || l !== main);
  await db.update(businesses).set({ pageLanguages }).where(eq(businesses.id, business.id));
  await recordEventSafe({
    key: "languages.changed", category: "staff", businessId: business.id, actor: { type: "user", id: user.id }, channel: "web", result: "ok",
    metadata: { languages: (pro ? pageLanguages : [main]).join(", ") },
  });
  refresh();
  return { ok: "Saved. Your booking page uses this from now on." };
}
