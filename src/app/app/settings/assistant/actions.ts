"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { MAX_NOTES } from "@/lib/ai-plan";
import { requireBusiness } from "@/server/auth";
import { aiReady } from "@/server/ai/client";
import { screenIdentity } from "@/server/workspace-safety";

export type AssistantState = { error?: string; ok?: string } | undefined;

export async function saveAssistant(_: AssistantState, fd: FormData): Promise<AssistantState> {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return { error: "The AI assistant requires Pro." };
  if (!aiReady()) return { error: "The AI assistant isn't available yet." };
  const on = fd.has("on");
  const notes = String(fd.get("notes") ?? "").trim();
  if (notes.length > MAX_NOTES) return { error: `Keep the notes under ${MAX_NOTES.toLocaleString("en")} characters.` };
  const unsafe = await screenIdentity(business, "description", notes);
  if (unsafe) return unsafe;
  await db.update(businesses).set({ aiAssistant: on, aiAssistantNotes: notes || null }).where(eq(businesses.id, business.id));
  refresh();
  return { ok: on ? "Saved. The assistant is on your booking page." : "Saved. The assistant is off." };
}
