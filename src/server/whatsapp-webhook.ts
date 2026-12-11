import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { messageJobs, whatsappOptOuts } from "@/db/schema";
import { recordEventSafe } from "./activity";
import { senderStatus } from "./whatsapp";

/** Replies that opt a number out of every CalBuz clinic's automatic messages, and back in. */
const STOP_WORDS = new Set(["stop", "stop all", "stopall", "unsubscribe", "opt out", "optout", "end", "quit"]);
const START_WORDS = new Set(["start", "unstop", "subscribe", "opt in", "optin"]);

export function verifySignature(raw: string, header: string | null): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!secret) return senderStatus().mode === "mock"; // unsigned only in development and tests
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  const given = Buffer.from(header.slice(7), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

interface WebhookBody {
  entry?: {
    changes?: {
      value?: {
        messages?: { from?: string; type?: string; text?: { body?: string }; button?: { text?: string; payload?: string } }[];
        statuses?: { id?: string; status?: string; errors?: { code?: number }[] }[];
      };
    }[];
  }[];
}

/** Handles STOP/START replies and delivery statuses. Logs counts and codes only, never numbers or text. */
export async function handleWebhook(body: WebhookBody) {
  let stops = 0;
  let starts = 0;
  let statuses = 0;
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      for (const m of value.messages ?? []) {
        const digits = (m.from ?? "").replace(/\D/g, "");
        if (digits.length < 7) continue;
        const phone = `+${digits}`;
        const text = (m.text?.body ?? m.button?.text ?? m.button?.payload ?? "").trim().toLowerCase().replace(/[.!]+$/, "");
        if (STOP_WORDS.has(text)) {
          const existing = await db.query.whatsappOptOuts.findFirst({
            where: and(eq(whatsappOptOuts.phone, phone), isNull(whatsappOptOuts.businessId)),
          });
          if (!existing) await db.insert(whatsappOptOuts).values({ phone, businessId: null, source: "stop_reply" });
          stops++;
        } else if (START_WORDS.has(text)) {
          await db.delete(whatsappOptOuts).where(and(eq(whatsappOptOuts.phone, phone), isNull(whatsappOptOuts.businessId)));
          starts++;
        }
      }
      for (const s of value.statuses ?? []) {
        if (!s.id || !s.status) continue;
        const code = s.errors?.[0]?.code;
        await db
          .update(messageJobs)
          .set({ deliveryStatus: code ? `${s.status}:${code}` : s.status, updatedAt: new Date() })
          .where(eq(messageJobs.providerMessageId, s.id));
        statuses++;
      }
    }
  }
  if (stops || starts) {
    await recordEventSafe({
      key: stops ? "messaging.whatsapp_stop" : "messaging.whatsapp_start",
      category: "messaging",
      actor: { type: "client" },
      channel: "api",
      result: "ok",
      metadata: { stops, starts },
    });
  }
  return { stops, starts, statuses };
}
