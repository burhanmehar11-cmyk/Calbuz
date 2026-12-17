import "server-only";
import { randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";
import { waDigits } from "@/lib/phone";

/**
 * Automatic WhatsApp messages through the WhatsApp Business Platform (Cloud API),
 * using approved templates. The manual click-to-chat links in src/lib/whatsapp.ts
 * are separate and keep working without any of this.
 *
 * Setup (see docs/clinic-queue.md):
 *   WHATSAPP_TOKEN            permanent system-user access token
 *   WHATSAPP_PHONE_NUMBER_ID  the sending number's id
 *   WHATSAPP_APP_SECRET       verifies webhook calls (STOP replies, delivery status)
 *   WHATSAPP_VERIFY_TOKEN     any string; also entered in Meta's webhook settings
 * Optional: WHATSAPP_API_VERSION, WHATSAPP_TEMPLATE_LANGUAGE, WHATSAPP_TEMPLATE_* names.
 * WHATSAPP_MOCK=1 sends nothing and records the message as sent by "mock"
 * (the default in `next dev`); it is refused in Vercel production. With
 * WHATSAPP_MOCK_OUTBOX=<file> the mock also appends each message to that file
 * as a JSON line, for end-to-end tests.
 */

export type TemplateKind = "appointment_reminder" | "queue_ticket" | "turn_alert" | "follow_up";

export const TEMPLATE_DEFAULTS: Record<TemplateKind, { env: string; name: string }> = {
  appointment_reminder: { env: "WHATSAPP_TEMPLATE_REMINDER", name: "calbuz_appointment_reminder" },
  queue_ticket: { env: "WHATSAPP_TEMPLATE_TICKET", name: "calbuz_queue_ticket" },
  turn_alert: { env: "WHATSAPP_TEMPLATE_TURN", name: "calbuz_turn_alert" },
  follow_up: { env: "WHATSAPP_TEMPLATE_FOLLOW_UP", name: "calbuz_follow_up" },
};

export function templateName(kind: TemplateKind): string {
  const d = TEMPLATE_DEFAULTS[kind];
  return process.env[d.env]?.trim() || d.name;
}

export type SenderMode = "cloud" | "mock" | "missing";

export function senderStatus(): { mode: SenderMode; missing: string[] } {
  const production = process.env.VERCEL_ENV === "production";
  if (process.env.WHATSAPP_MOCK === "1" && !production) return { mode: "mock", missing: [] };
  const missing = ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"].filter((k) => !process.env[k]?.trim());
  if (missing.length === 0) return { mode: "cloud", missing: [] };
  if (process.env.NODE_ENV === "development") return { mode: "mock", missing: [] };
  return { mode: "missing", missing };
}

export interface TemplateMessage {
  kind: TemplateKind;
  /** E.164 */
  to: string;
  /** Body {{1}}, {{2}}, … in order. */
  body: string[];
  /** Suffix for the template's single URL button ({{1}} in its URL). */
  buttonUrlSuffix?: string;
}

/** A business's own connected number (see whatsapp-connect.ts); without it the platform number sends. */
export interface Sender {
  phoneNumberId: string;
  token: string;
}

export type SendResult =
  | { ok: true; provider: "cloud" | "own" | "mock"; id: string }
  | { ok: false; retryable: boolean; code: string; detail?: string };

/** Messages the mock sender accepted, newest last (development and tests only). */
export const mockOutbox: { at: Date; kind: TemplateKind; to: string; body: string[]; buttonUrlSuffix?: string; from?: string }[] = [];

export async function sendTemplate(msg: TemplateMessage, own?: Sender | null): Promise<SendResult> {
  const status = senderStatus();
  // The mock wins even over a connected number, so tests never reach Meta.
  if (status.mode === "mock" || (own && own.token.startsWith("mock-token-"))) {
    const from = own ? own.phoneNumberId : "platform";
    mockOutbox.push({ at: new Date(), ...msg, from });
    if (mockOutbox.length > 500) mockOutbox.shift();
    console.log(`[whatsapp:mock] ${templateName(msg.kind)} → •••${waDigits(msg.to).slice(-3)}`);
    const id = `mock_${randomUUID()}`;
    const file = process.env.WHATSAPP_MOCK_OUTBOX?.trim();
    if (file) {
      appendFileSync(file, JSON.stringify({ id, at: new Date().toISOString(), template: templateName(msg.kind), from, ...msg }) + "\n");
    }
    return { ok: true, provider: "mock", id };
  }
  if (!own && status.mode === "missing") return { ok: false, retryable: true, code: "sender_not_configured" };

  const version = process.env.WHATSAPP_API_VERSION?.trim() || "v23.0";
  const phoneNumberId = own ? own.phoneNumberId : process.env.WHATSAPP_PHONE_NUMBER_ID!.trim();
  const token = own ? own.token : process.env.WHATSAPP_TOKEN!.trim();
  const url = `https://graph.facebook.com/${version}/${phoneNumberId}/messages`;
  const components: unknown[] = [];
  if (msg.body.length) components.push({ type: "body", parameters: msg.body.map((text) => ({ type: "text", text })) });
  if (msg.buttonUrlSuffix) {
    components.push({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: msg.buttonUrlSuffix }] });
  }
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: waDigits(msg.to),
        type: "template",
        template: {
          name: templateName(msg.kind),
          language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || "en" },
          components,
        },
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { ok: false, retryable: true, code: "network" };
  }
  const json = (await res.json().catch(() => null)) as {
    messages?: { id: string }[];
    error?: { code?: number; error_subcode?: number; message?: string; error_data?: { details?: string } };
  } | null;
  if (res.ok && json?.messages?.[0]?.id) return { ok: true, provider: own ? "own" : "cloud", id: json.messages[0].id };
  const err = json?.error;
  const code = err?.code ? `wa_${err.code}${err.error_subcode ? `_${err.error_subcode}` : ""}` : `http_${res.status}`;
  // Meta's own explanation, for the server log. It names the template or ids, never the recipient.
  console.warn(`[whatsapp] ${templateName(msg.kind)} rejected: ${code} ${err?.message ?? ""} ${err?.error_data?.details ?? ""}`.trim());
  // Rate limits and server errors are worth retrying; template or number problems are not.
  const retryable = res.status === 429 || res.status >= 500 || json?.error?.code === 130429 || json?.error?.code === 131016;
  // Meta's explanation, kept for staff. Never includes the recipient's number.
  const detail = [err?.message, err?.error_data?.details].filter(Boolean).join(" · ").replace(/\+?\d{8,}/g, "[number]").slice(0, 200) || undefined;
  return { ok: false, retryable, code, detail };
}
