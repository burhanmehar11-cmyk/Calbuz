"use server";

import { hasPro } from "@/lib/access";
import type { ServiceDraft } from "@/server/ai/writer";
import { draftService } from "@/server/ai/writer";
import { AiError, aiReady } from "@/server/ai/client";
import { finishTurn, returnTurn, takeTurn } from "@/server/ai/usage";
import { requireBusiness } from "@/server/auth";

export type Brief = { name: string; kind: string; minutes: number; price: string; where: string; description: string; notes: string };
export type Written = { draft: ServiceDraft; error?: undefined } | { error: string };

const KIND: Record<string, string> = { one_on_one: "one client at a time", group: "a group", package: "a package of several sessions" };
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** "Write with AI" in the service editor. Nothing is saved: the owner picks what to use, then saves the service. */
export async function writeService(brief: Brief): Promise<Written> {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return { error: "Writing with AI requires Pro." };
  if (!aiReady()) return { error: "Writing with AI isn't available yet." };
  const name = text(brief.name, 120);
  if (!name) return { error: "Give the service a name first." };

  const turn = await takeTurn(business, "write");
  if ("stop" in turn)
    return { error: turn.stop === "month" ? "You've used this month's AI drafts. They start again next month." : "AI writing is taking a break. Try again tomorrow." };
  try {
    const { draft, usage } = await draftService({
      business: business.name,
      service: {
        name,
        for: KIND[text(brief.kind, 20)] ?? KIND.one_on_one,
        minutes: Number(brief.minutes) || null,
        price: text(brief.price, 20) ? `${text(brief.price, 20)} ${business.currency}` : "free",
        where: text(brief.where, 40) || null,
      },
      notes: text(brief.notes, 600) || null,
      description: text(brief.description, 1000) || null,
    });
    await finishTurn(turn.id, usage);
    return { draft };
  } catch (err) {
    const failed = err instanceof AiError ? err : null;
    if (!failed) console.error("[ai] writer failed", err);
    if (failed?.usage.output) await finishTurn(turn.id, failed.usage);
    else await returnTurn(turn.id);
    return { error: failed?.code === "declined" ? "The AI couldn't write this one. Try describing the service another way." : "The AI couldn't write a draft just now. Try again in a moment." };
  }
}
