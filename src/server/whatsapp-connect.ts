import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationConnections, type IntegrationSettings } from "@/db/schema";
import { recordEventSafe } from "./activity";
import { mockLog } from "./integrations/mock";
import { appUrl } from "./messages";
import { integrationsMock } from "./integrations/providers";
import { seal, sealingConfigured, unseal } from "./integrations/seal";
import { TEMPLATE_DEFAULTS, templateName, type TemplateKind } from "./whatsapp";

/**
 * A business connects its own WhatsApp number to CalBuz with Meta's Embedded
 * Signup, including numbers already in the WhatsApp Business app (Meta calls
 * this "coexistence"): the owner confirms on their phone, keeps chatting in the
 * app, and CalBuz sends its automatic messages from the same number. Meta bills
 * those messages to the business's own WhatsApp account.
 *
 * Server setup (see docs/whatsapp-connect.md):
 *   META_APP_ID              the Meta app (a Tech Provider app)
 *   WHATSAPP_APP_SECRET      that app's secret; also verifies webhooks
 *   WHATSAPP_ES_CONFIG_ID    the Facebook Login for Business configuration id
 *   INTEGRATIONS_KEY         seals the business token
 * INTEGRATIONS_MOCK=1 simulates the whole flow (development and tests).
 */

const graph = () => `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION?.trim() || "v23.0"}`;

export interface SignupSetup {
  mock: boolean;
  missing: string[];
  appId: string;
  configId: string;
  version: string;
}

export function signupSetup(): SignupSetup {
  const mock = integrationsMock();
  const appId = process.env.META_APP_ID?.trim() ?? "";
  const configId = process.env.WHATSAPP_ES_CONFIG_ID?.trim() ?? "";
  const missing: string[] = [];
  if (!sealingConfigured()) missing.push("INTEGRATIONS_KEY");
  if (!mock) {
    if (!appId) missing.push("META_APP_ID");
    if (!process.env.WHATSAPP_APP_SECRET?.trim()) missing.push("WHATSAPP_APP_SECRET");
    if (!configId) missing.push("WHATSAPP_ES_CONFIG_ID");
  }
  return { mock, missing, appId, configId, version: process.env.WHATSAPP_API_VERSION?.trim() || "v23.0" };
}

/** The templates CalBuz creates on a newly connected account (positional, English, Utility). */
function templateDefinitions(): { kind: TemplateKind; body: string; example: string[]; button: string; sample: string }[] {
  return [
    {
      kind: "queue_ticket",
      body: "Hello from {{1}}. Your visit: {{2}}. Your queue ticket is #{{3}}. Watch the live queue to see when it's your turn.",
      example: ["Shifa Clinic", "Fri 11 Dec, 10:40 AM with Dr Amina", "14"],
      button: "Live queue",
      sample: "b/abc123",
    },
    {
      kind: "turn_alert",
      body: "Update from {{1}}: Your turn is coming up in about {{2}} minutes. Check your live queue before you leave.",
      example: ["Shifa Clinic", "15"],
      button: "Live queue",
      sample: "b/abc123",
    },
    {
      kind: "follow_up",
      body: "Hello from {{1}}. Would you like to book a follow-up with us? Choose a time that works for you.",
      example: ["Shifa Clinic"],
      button: "Book follow-up",
      sample: "shifa-clinic/consultation?ref=follow_up",
    },
    {
      kind: "appointment_reminder",
      body: "Reminder from {{1}}: your appointment is on {{2}} at {{3}}. Use the link to see the details or change it.",
      example: ["Shifa Clinic", "Fri 11 Dec", "10:40 AM Asia/Karachi"],
      button: "My booking",
      sample: "b/abc123",
    },
  ];
}

type GraphResult = { ok: true; json: Record<string, unknown> } | { ok: false; status: number; code: string };

async function call(method: "GET" | "POST" | "DELETE", path: string, token: string | null, body?: unknown): Promise<GraphResult> {
  let res: Response;
  try {
    res = await fetch(`${graph()}/${path}`, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return { ok: false, status: 0, code: "network" };
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: { code?: number } };
  if (res.ok && !json.error) return { ok: true, json };
  return { ok: false, status: res.status, code: json.error?.code ? `meta_${json.error.code}` : `http_${res.status}` };
}

const idPattern = /^\d{5,25}$/;

/**
 * Finishes Embedded Signup for a business: exchanges the 5-minute code for the
 * business token, subscribes CalBuz to the account's webhooks, starts Meta's
 * required contact and history sync for WhatsApp Business app numbers, creates
 * CalBuz's message templates and saves the connection.
 */
export async function completeSignup(
  business: { id: string; ownerId: string },
  input: { code: string; wabaId: string; phoneNumberId: string },
): Promise<{ error?: string; ok?: string }> {
  const setup = signupSetup();
  if (setup.missing.length) return { error: "WhatsApp connect isn't set up on the server yet." };
  if (!input.code || input.code.length > 2000 || !idPattern.test(input.wabaId) || !idPattern.test(input.phoneNumberId)) {
    return { error: "Meta didn't send back the account details. Please try again." };
  }

  // Someone else's business already sends from this number.
  const taken = await db.query.integrationConnections.findFirst({
    where: and(eq(integrationConnections.provider, "whatsapp"), eq(integrationConnections.externalAccountId, input.phoneNumberId)),
  });
  if (taken && taken.businessId !== business.id) return { error: "This WhatsApp number is already connected to another CalBuz account." };

  let token: string;
  let settings: IntegrationSettings;
  let label: string;
  const fail = async (step: string, code: string) => {
    await recordEventSafe({
      key: "integration.whatsapp_failed",
      category: "customer",
      businessId: business.id,
      actor: { type: "user", id: business.ownerId },
      channel: "web",
      result: "failed",
      reasonCode: code,
      metadata: { step },
    });
    return { error: `WhatsApp didn't finish connecting (${step}). Please try again.` };
  };

  if (setup.mock) {
    if (!input.code.startsWith("mock_")) return fail("code", "mock_code");
    token = `mock-token-${input.phoneNumberId}`;
    label = `+1 555 01${input.phoneNumberId.slice(-2)}`;
    settings = {
      wabaId: input.wabaId,
      displayPhone: label,
      onBizApp: true,
      templates: Object.fromEntries(templateDefinitions().map((t) => [templateName(t.kind), "PENDING"])),
    };
    mockLog({ type: "whatsapp_connect", wabaId: input.wabaId, phoneNumberId: input.phoneNumberId, steps: ["token", "subscribe", "sync", "history", "templates"] });
  } else {
    const appId = setup.appId;
    const secret = process.env.WHATSAPP_APP_SECRET!.trim();
    const exchange = await call(
      "GET",
      `oauth/access_token?${new URLSearchParams({ client_id: appId, client_secret: secret, code: input.code })}`,
      null,
    );
    if (!exchange.ok || typeof exchange.json.access_token !== "string") return fail("token", exchange.ok ? "no_token" : exchange.code);
    token = exchange.json.access_token;

    const sub = await call("POST", `${input.wabaId}/subscribed_apps`, token);
    if (!sub.ok) return fail("webhooks", sub.code);

    const phone = await call("GET", `${input.phoneNumberId}?fields=display_phone_number,verified_name,is_on_biz_app,platform_type`, token);
    const info = phone.ok ? phone.json : {};
    const onBizApp = info.is_on_biz_app === true;
    label = [info.verified_name, info.display_phone_number].filter((v) => typeof v === "string" && v).join(" · ") || "WhatsApp Business";

    if (onBizApp) {
      // Meta requires both within 24 hours of onboarding, once each. History
      // arrives by webhook only if the business agreed; CalBuz doesn't keep it.
      for (const sync_type of ["smb_app_state_sync", "history"]) {
        const r = await call("POST", `${input.phoneNumberId}/smb_app_data`, token, { messaging_product: "whatsapp", sync_type });
        if (!r.ok) console.warn(`[whatsapp-connect] ${sync_type} sync not accepted: ${r.code}`);
      }
    }

    settings = { wabaId: input.wabaId, displayPhone: typeof info.display_phone_number === "string" ? info.display_phone_number : undefined, onBizApp, templates: await createTemplates(input.wabaId, token) };
  }

  const values = {
    businessId: business.id,
    provider: "whatsapp" as const,
    externalAccountId: input.phoneNumberId,
    accountLabel: label,
    accessTokenEnc: seal(token),
    settings,
    status: "active",
    lastError: null,
    updatedAt: new Date(),
  };
  // One WhatsApp number per business: connecting another replaces it.
  await db.transaction(async (tx) => {
    await tx.delete(integrationConnections).where(and(eq(integrationConnections.businessId, business.id), eq(integrationConnections.provider, "whatsapp")));
    await tx.insert(integrationConnections).values(values);
  });
  await recordEventSafe({
    key: "integration.connected",
    category: "customer",
    businessId: business.id,
    actor: { type: "user", id: business.ownerId },
    channel: "web",
    result: "ok",
    metadata: { provider: "whatsapp", on_biz_app: settings.onBizApp ? "yes" : "no" },
  });
  return { ok: "WhatsApp is connected. Meta reviews the message templates, usually within minutes." };
}

/** Creates CalBuz's templates on the business's account. An existing one with the same name counts as created. */
async function createTemplates(wabaId: string, token: string): Promise<Record<string, string>> {
  const origin = appUrl();
  const out: Record<string, string> = {};
  for (const t of templateDefinitions()) {
    const name = templateName(t.kind);
    const r = await call("POST", `${wabaId}/message_templates`, token, {
      name,
      language: process.env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || "en",
      category: "UTILITY",
      parameter_format: "positional",
      components: [
        { type: "BODY", text: t.body, example: { body_text: [t.example] } },
        { type: "FOOTER", text: "Reply STOP to opt out" },
        { type: "BUTTONS", buttons: [{ type: "URL", text: t.button, url: `${origin}/{{1}}`, example: [`${origin}/${t.sample}`] }] },
      ],
    });
    out[name] = r.ok ? String(r.json.status ?? "PENDING") : r.code === "meta_100" ? "EXISTS" : `ERROR:${r.code}`;
  }
  return out;
}

/** Re-reads the templates' review status from Meta (owner's Refresh button). */
export async function refreshTemplateStatus(businessId: string): Promise<void> {
  const conn = await whatsappConnection(businessId);
  if (!conn?.accessTokenEnc || !conn.settings.wabaId) return;
  if (integrationsMock()) {
    // Test mode: Meta "approves" everything on the first check.
    const templates = Object.fromEntries(Object.keys(conn.settings.templates ?? {}).map((n) => [n, "APPROVED"]));
    await db.update(integrationConnections).set({ settings: { ...conn.settings, templates }, updatedAt: new Date() }).where(eq(integrationConnections.id, conn.id));
    return;
  }
  const r = await call("GET", `${conn.settings.wabaId}/message_templates?fields=name,status&limit=100`, unseal(conn.accessTokenEnc));
  if (!r.ok) return;
  const ours = new Set(Object.keys(TEMPLATE_DEFAULTS).map((k) => templateName(k as TemplateKind)));
  const templates: Record<string, string> = { ...conn.settings.templates };
  for (const t of (r.json.data as { name?: string; status?: string }[] | undefined) ?? []) {
    if (t.name && t.status && ours.has(t.name)) templates[t.name] = t.status;
  }
  await db.update(integrationConnections).set({ settings: { ...conn.settings, templates }, updatedAt: new Date() }).where(eq(integrationConnections.id, conn.id));
}

export async function whatsappConnection(businessId: string) {
  return db.query.integrationConnections.findFirst({
    where: and(eq(integrationConnections.businessId, businessId), eq(integrationConnections.provider, "whatsapp")),
  });
}

/** The business's own sending number, when connected and working. */
export async function businessSender(businessId: string): Promise<OwnSender | null> {
  const conn = await whatsappConnection(businessId);
  if (!conn || conn.status !== "active" || !conn.accessTokenEnc) return null;
  try {
    const approved = new Set(Object.entries(conn.settings.templates ?? {}).filter(([, s]) => usable(s)).map(([n]) => n));
    return { phoneNumberId: conn.externalAccountId, token: unseal(conn.accessTokenEnc), approved };
  } catch {
    return null;
  }
}

export type OwnSender = { phoneNumberId: string; token: string; approved: Set<string> };
export const usable = (status: string) => status === "APPROVED" || status === "EXISTS";

/** message_template_status_update webhooks: keep the review status of CalBuz's templates current. */
export async function handleTemplateStatus(wabaId: string, name: string, event: string): Promise<void> {
  const rows = await db.select().from(integrationConnections).where(eq(integrationConnections.provider, "whatsapp"));
  for (const conn of rows.filter((r) => r.settings.wabaId === wabaId && r.settings.templates && name in r.settings.templates)) {
    await db.update(integrationConnections)
      .set({ settings: { ...conn.settings, templates: { ...conn.settings.templates, [name]: event } }, updatedAt: new Date() })
      .where(eq(integrationConnections.id, conn.id));
  }
}

/** The business that owns a phone number id, for webhooks sent to its own number. */
export async function businessForPhoneNumberId(phoneNumberId: string): Promise<string | null> {
  if (!idPattern.test(phoneNumberId)) return null;
  const conn = await db.query.integrationConnections.findFirst({
    where: and(eq(integrationConnections.provider, "whatsapp"), eq(integrationConnections.externalAccountId, phoneNumberId)),
  });
  return conn?.businessId ?? null;
}

/** Stops CalBuz's webhooks for the account when the owner disconnects here. The number itself stays theirs. */
export async function unsubscribeWhatsApp(conn: { accessTokenEnc: string | null; settings: IntegrationSettings }) {
  if (integrationsMock() || !conn.accessTokenEnc || !conn.settings.wabaId) return;
  try {
    await call("DELETE", `${conn.settings.wabaId}/subscribed_apps`, unseal(conn.accessTokenEnc));
  } catch {
    // Meta also drops the link when the business removes CalBuz in the app.
  }
}

/** account_update webhooks: the business disconnected CalBuz in the app (PARTNER_REMOVED), or other account changes. */
export async function handleAccountUpdate(wabaId: string, event: string): Promise<boolean> {
  if (event !== "PARTNER_REMOVED" && event !== "ACCOUNT_DELETED") return false;
  const rows = await db.select().from(integrationConnections).where(eq(integrationConnections.provider, "whatsapp"));
  const mine = rows.filter((r) => r.settings.wabaId === wabaId);
  for (const conn of mine) {
    await db.update(integrationConnections)
      .set({ status: "error", lastError: "disconnected_in_whatsapp", accessTokenEnc: null, updatedAt: new Date() })
      .where(eq(integrationConnections.id, conn.id));
    await recordEventSafe({
      key: "integration.whatsapp_removed",
      category: "customer",
      businessId: conn.businessId,
      actor: { type: "system" },
      channel: "api",
      result: "ok",
      metadata: { event },
    });
  }
  return mine.length > 0;
}
