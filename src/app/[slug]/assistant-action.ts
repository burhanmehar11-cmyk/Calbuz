"use server";

import { hasPro } from "@/lib/access";
import { isTimeZone } from "@/lib/countries";
import { MAX_LINES, MAX_TEXT, type AssistantAnswer, type ChatLine } from "@/lib/assistant";
import { AiError, aiReady } from "@/server/ai/client";
import { answerVisitor } from "@/server/ai/assistant";
import { finishTurn, returnTurn, takeTurn } from "@/server/ai/usage";
import { visitorKey } from "@/server/visitor";
import { getBusinessBySlug } from "@/server/public";

/** `closed`: there's no point in asking again for now. */
export type Asked = { answer: AssistantAnswer; error?: undefined } | { error: string; closed?: boolean };

const CLOSED: Asked = { error: "The assistant isn't available right now. You can still pick a service below.", closed: true };

function readChat(raw: unknown): ChatLine[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-MAX_LINES).flatMap((line): ChatLine[] => {
    const from = line?.from === "visitor" ? "visitor" : line?.from === "assistant" ? "assistant" : null;
    const text = typeof line?.text === "string" ? line.text.trim().slice(0, from === "visitor" ? MAX_TEXT : 800) : "";
    return from && text ? [{ from, text }] : [];
  });
}

/** One question to the booking page's AI assistant. The chat lives in the visitor's browser; nothing of it is kept here. */
export async function askAssistant(slug: string, lines: ChatLine[], timeZone: string): Promise<Asked> {
  const business = await getBusinessBySlug(String(slug));
  if (!business || !aiReady() || !hasPro(business) || !business.aiAssistant) return CLOSED;
  const chat = readChat(lines);
  if (chat.at(-1)?.from !== "visitor") return { error: "Type a question first." };

  const turn = await takeTurn(business, "assistant", await visitorKey());
  if ("stop" in turn)
    return turn.stop === "visitor" ? { error: "That's all the questions we can take for now. Please pick a service below.", closed: true } : CLOSED;
  const zone = String(timeZone);
  try {
    const { answer, usage } = await answerVisitor(business, chat, isTimeZone(zone) ? zone : business.timezone);
    await finishTurn(turn.id, usage);
    return { answer };
  } catch (err) {
    const failed = err instanceof AiError ? err : null;
    if (!failed) console.error("[ai] assistant failed", err);
    if (failed?.usage.output) await finishTurn(turn.id, failed.usage);
    else await returnTurn(turn.id);
    if (failed?.code === "declined") return { error: `The assistant can't help with that. Please ask ${business.name} directly.` };
    return { error: "The assistant couldn't answer just now. Try again in a moment, or pick a service below." };
  }
}
