import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { messageJobs, whatsappOptOuts } from "@/db/schema";
import { recordEventSafe } from "./activity";
import { senderStatus } from "./whatsapp";
import { businessForPhoneNumberId, handleAccountUpdate, handleTemplateStatus } from "./whatsapp-connect";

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
    /** The WhatsApp Business account (WABA) id. */
    id?: string;
    changes?: {
      field?: string;
      value?: {
        event?: string;
        message_template_name?: string;
        metadata?: { phone_number_id?: string };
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
  let removed = 0;
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      if (change.field === "account_update") {
        if (entry.id && value.event && (await handleAccountUpdate(entry.id, value.event))) removed++;
        continue;
      }
      if (change.field === "message_template_status_update") {
        if (entry.id && value.message_template_name && value.event) await handleTemplateStatus(entry.id, value.message_template_name, value.event);
        continue;
      }
      // Coexistence numbers also send history, smb_app_state_sync and
      // smb_message_echoes: CalBuz keeps no chat content, so they are only acknowledged.
      if (change.field && change.field !== "messages") continue;
      // A STOP sent to a business's own number opts out of that business only;
      // to the CalBuz number, of every business that sends from it.
      const ownNumber = value.metadata?.phone_number_id ? await businessForPhoneNumberId(value.metadata.phone_number_id) : null;
      const scope = (phone: string) =>
        ownNumber ? and(eq(whatsappOptOuts.phone, phone), eq(whatsappOptOuts.businessId, ownNumber)) : and(eq(whatsappOptOuts.phone, phone), isNull(whatsappOptOuts.businessId));
      for (const m of value.messages ?? []) {
        const digits = (m.from ?? "").replace(/\D/g, "");
        if (digits.length < 7) continue;
        const phone = `+${digits}`;
        const text = (m.text?.body ?? m.button?.text ?? m.button?.payload ?? "").trim().toLowerCase().replace(/[.!]+$/, "");
        if (STOP_WORDS.has(text)) {
          const existing = await db.query.whatsappOptOuts.findFirst({ where: scope(phone) });
          if (!existing) await db.insert(whatsappOptOuts).values({ phone, businessId: ownNumber, source: "stop_reply" });
          stops++;
        } else if (START_WORDS.has(text)) {
          await db.delete(whatsappOptOuts).where(scope(phone));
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
  return { stops, starts, statuses, removed };
}
