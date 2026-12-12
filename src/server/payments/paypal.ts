import "server-only";
import { randomUUID } from "node:crypto";
import { IntegrationError } from "../integrations/oauth";
import { mockLines, mockLog } from "../integrations/mock";
import { clientId, clientSecret, integrationsMock, paypalApi, PROVIDERS } from "../integrations/providers";

/**
 * PayPal Checkout (Orders v2) with the business's PayPal account as the payee:
 * the client pays the business directly; CalBuz's REST app only creates and
 * captures the order. The business connects by logging in with PayPal once,
 * which gives its merchant ID (payer_id).
 *
 * Server settings: PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_ENV
 * (live, or sandbox for testing) and PAYPAL_WEBHOOK_ID (the webhook at
 * <APP_URL>/api/payments/paypal/webhook).
 */

const P = PROVIDERS.paypal;
export const paypalWebhookId = () => (process.env.PAYPAL_WEBHOOK_ID ?? "").trim();

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- PayPal's JSON, read field by field
type Json = Record<string, any>;

let appToken: { value: string; until: number } | null = null;

/** The REST app's own access token (client credentials), cached until shortly before it expires. */
async function token(): Promise<string> {
  if (appToken && appToken.until > Date.now()) return appToken.value;
  const res = await fetch(`${paypalApi()}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId(P)}:${clientSecret(P)}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !json.access_token) throw new IntegrationError(json.error ?? `http_${res.status}`, "PayPal refused the app's credentials");
  appToken = { value: json.access_token, until: Date.now() + Math.max(60, (json.expires_in ?? 3600) - 300) * 1000 };
  return appToken.value;
}

async function paypal(path: string, opts: { method?: "GET" | "POST"; body?: unknown; requestId?: string } = {}): Promise<{ status: number; json: Json }> {
  const headers: Record<string, string> = { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" };
  if (opts.requestId) headers["PayPal-Request-Id"] = opts.requestId;
  const res = await fetch(`${paypalApi()}${path}`, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as Json;
  return { status: res.status, json };
}

const issue = (json: Json, status: number) => String(json.details?.[0]?.issue ?? json.name ?? `http_${status}`).slice(0, 60);

export interface PaypalOrder {
  id: string;
  /** CREATED | APPROVED | COMPLETED | VOIDED | PAYER_ACTION_REQUIRED */
  status: string;
  approveUrl: string | null;
  /** Set once the money is captured. */
  captureId: string | null;
  captureStatus: string | null;
}

function toOrder(o: Json): PaypalOrder {
  const capture = o.purchase_units?.[0]?.payments?.captures?.[0];
  const approve = (o.links ?? []).find((l: Json) => l.rel === "payer-action" || l.rel === "approve");
  return { id: o.id, status: o.status, approveUrl: approve?.href ?? null, captureId: capture?.id ?? null, captureStatus: capture?.status ?? null };
}

export async function createOrder(input: {
  paymentId: string;
  bookingId: string;
  merchantId: string;
  currency: string;
  value: string;
  description: string;
  brandName: string;
  returnUrl: string;
  cancelUrl: string;
}): Promise<PaypalOrder> {
  if (integrationsMock()) {
    const id = `MOCKORDER${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
    const origin = new URL(input.cancelUrl).origin;
    const sep = input.returnUrl.includes("?") ? "&" : "?";
    const url =
      `${origin}/api/payments/mock/checkout?provider=paypal&id=${id}` +
      `&success=${encodeURIComponent(`${input.returnUrl}${sep}token=${id}&PayerID=MOCKPAYER`)}&cancel=${encodeURIComponent(input.cancelUrl)}`;
    mockLog({ type: "paypal_order_created", id, payee: input.merchantId, value: input.value, currency: input.currency });
    return { id, status: "PAYER_ACTION_REQUIRED", approveUrl: url, captureId: null, captureStatus: null };
  }
  const { status, json } = await paypal("/v2/checkout/orders", {
    requestId: `calbuz-order-${input.paymentId}`,
    body: {
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: input.bookingId,
          custom_id: input.paymentId,
          description: input.description.slice(0, 127),
          amount: { currency_code: input.currency, value: input.value },
          payee: { merchant_id: input.merchantId },
        },
      ],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: input.brandName.slice(0, 127),
            user_action: "PAY_NOW",
            shipping_preference: "NO_SHIPPING",
            return_url: input.returnUrl,
            cancel_url: input.cancelUrl,
          },
        },
      },
    },
  });
  if (status >= 300) throw new IntegrationError(issue(json, status), `PayPal couldn't create the order (${status})`);
  return toOrder(json);
}

export async function getOrder(id: string): Promise<PaypalOrder> {
  if (integrationsMock()) return mockOrder(id);
  const { status, json } = await paypal(`/v2/checkout/orders/${encodeURIComponent(id)}`);
  if (status >= 300) throw new IntegrationError(issue(json, status), `PayPal couldn't find the order (${status})`);
  return toOrder(json);
}

/** Takes the approved payment. Safe to repeat: an order captured already is read back instead. */
export async function captureOrder(id: string): Promise<PaypalOrder> {
  if (integrationsMock()) {
    const o = mockOrder(id);
    if (o.status === "APPROVED") {
      mockLog({ type: "paypal_captured", id, captureId: `MOCKCAPTURE${id.slice(-6)}` });
      return mockOrder(id);
    }
    return o;
  }
  const { status, json } = await paypal(`/v2/checkout/orders/${encodeURIComponent(id)}/capture`, { method: "POST", body: {}, requestId: `calbuz-capture-${id}` });
  if (status < 300) return toOrder(json);
  if (issue(json, status) === "ORDER_ALREADY_CAPTURED") return getOrder(id);
  throw new IntegrationError(issue(json, status), `PayPal couldn't capture the order (${status})`);
}

function mockOrder(id: string): PaypalOrder {
  const lines = mockLines();
  const captured = lines.find((l) => l.type === "paypal_captured" && l.id === id);
  if (captured) return { id, status: "COMPLETED", approveUrl: null, captureId: captured.captureId, captureStatus: "COMPLETED" };
  const approved = lines.some((l) => l.type === "mock_paid" && l.id === id);
  return { id, status: approved ? "APPROVED" : "PAYER_ACTION_REQUIRED", approveUrl: null, captureId: null, captureStatus: null };
}

/** Asks PayPal whether a webhook call really came from PayPal for our webhook. */
export async function verifyPaypalWebhook(headers: Headers, event: unknown): Promise<boolean> {
  const webhookId = paypalWebhookId();
  if (!webhookId) return false;
  const h = (n: string) => headers.get(n) ?? "";
  const { status, json } = await paypal("/v1/notifications/verify-webhook-signature", {
    body: {
      auth_algo: h("paypal-auth-algo"),
      cert_url: h("paypal-cert-url"),
      transmission_id: h("paypal-transmission-id"),
      transmission_sig: h("paypal-transmission-sig"),
      transmission_time: h("paypal-transmission-time"),
      webhook_id: webhookId,
      webhook_event: event,
    },
  });
  return status < 300 && json.verification_status === "SUCCESS";
}
