import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { IntegrationError } from "../integrations/oauth";
import { mockLines, mockLog } from "../integrations/mock";
import { integrationsMock } from "../integrations/providers";

/**
 * Stripe Connect, the way Standard accounts work: each business has its own
 * Stripe account (created here, finished on Stripe's onboarding pages) and
 * clients pay it directly with Checkout (direct charges). CalBuz takes no fee.
 *
 * Server settings: STRIPE_SECRET_KEY (the platform's secret key, sk_…) and
 * STRIPE_WEBHOOK_SECRET (whsec_…, a Connect webhook endpoint at
 * <APP_URL>/api/payments/stripe/webhook).
 */

const API = "https://api.stripe.com/v1";

export const stripeKey = () => (process.env.STRIPE_SECRET_KEY ?? "").trim();
export const stripeWebhookSecret = () => (process.env.STRIPE_WEBHOOK_SECRET ?? "").trim();

/** What's missing before businesses can connect Stripe (empty = ready). */
export function stripeMissingSetup(): string[] {
  if (integrationsMock()) return [];
  return stripeKey() ? [] : ["STRIPE_SECRET_KEY"];
}

type Params = { [k: string]: string | number | boolean | undefined | Params };

/** Stripe's form encoding: nested keys become a[b][c]. */
function encode(params: Params, prefix = "", out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") encode(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Stripe's JSON, read field by field
type Json = Record<string, any>;

async function stripe(path: string, opts: { method?: "GET" | "POST"; params?: Params; account?: string; idempotencyKey?: string } = {}): Promise<Json> {
  const headers: Record<string, string> = { Authorization: `Bearer ${stripeKey()}` };
  if (opts.account) headers["Stripe-Account"] = opts.account;
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
  let body: string | undefined;
  if (opts.params) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = encode(opts.params).toString();
  }
  const res = await fetch(`${API}${path}`, { method: opts.method ?? (body ? "POST" : "GET"), headers, body, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  const json = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok) {
    const e = json.error ?? {};
    throw new IntegrationError(String(e.code ?? e.type ?? `http_${res.status}`).slice(0, 60), String(e.message ?? `Stripe answered ${res.status}`));
  }
  return json;
}

/* ---------- Connected accounts ---------- */

export interface StripeAccount {
  id: string;
  chargesEnabled: boolean;
  detailsSubmitted: boolean;
  label: string;
}

const toAccount = (a: Json): StripeAccount => ({
  id: a.id,
  chargesEnabled: Boolean(a.charges_enabled),
  detailsSubmitted: Boolean(a.details_submitted),
  label: a.business_profile?.name || a.settings?.dashboard?.display_name || a.email || a.id,
});

/** A new account for the business, with the full Stripe Dashboard, Stripe-collected details and its own fees. */
export async function createAccount(input: { country: string; email: string; businessName: string; businessId: string }): Promise<string> {
  if (integrationsMock()) {
    const id = `acct_mock_${randomUUID().slice(0, 8)}`;
    mockLog({ type: "stripe_account_created", id, country: input.country });
    return id;
  }
  const a = await stripe("/accounts", {
    params: {
      country: input.country,
      email: input.email,
      business_profile: { name: input.businessName },
      controller: {
        fees: { payer: "account" },
        losses: { payments: "stripe" },
        stripe_dashboard: { type: "full" },
        requirement_collection: "stripe",
      },
      metadata: { calbuz_business_id: input.businessId },
    },
    idempotencyKey: `calbuz-account-${input.businessId}-${new Date().toISOString().slice(0, 13)}`,
  });
  return a.id;
}

/** Stripe's onboarding pages for the account. */
export async function onboardingLink(account: string, refreshUrl: string, returnUrl: string): Promise<string> {
  if (integrationsMock()) {
    const u = new URL(refreshUrl);
    return `${u.origin}/api/payments/mock/stripe-onboarding?account=${encodeURIComponent(account)}&return=${encodeURIComponent(returnUrl)}`;
  }
  const link = await stripe("/account_links", {
    params: { account, refresh_url: refreshUrl, return_url: returnUrl, type: "account_onboarding" },
  });
  return link.url;
}

export async function getAccount(account: string): Promise<StripeAccount> {
  if (integrationsMock()) {
    const done = mockLines().some((l) => l.type === "stripe_onboarded" && l.id === account);
    return { id: account, chargesEnabled: done, detailsSubmitted: done, label: "Mock Stripe account" };
  }
  return toAccount(await stripe(`/accounts/${encodeURIComponent(account)}`));
}

export function accountFromEvent(obj: Json): StripeAccount {
  return toAccount(obj);
}

/* ---------- Checkout ---------- */

export interface StripeSession {
  id: string;
  url: string | null;
  paid: boolean;
  status: string; // open | complete | expired
  paymentIntent: string | null;
}

const toSession = (s: Json): StripeSession => ({
  id: s.id,
  url: s.url ?? null,
  paid: s.payment_status === "paid" || s.payment_status === "no_payment_required",
  status: s.status ?? "open",
  paymentIntent: typeof s.payment_intent === "string" ? s.payment_intent : (s.payment_intent?.id ?? null),
});

export async function createCheckout(input: {
  account: string;
  paymentId: string;
  bookingId: string;
  amount: number; // Stripe's unit
  currency: string;
  name: string;
  description: string;
  email: string | null;
  successUrl: string; // with {CHECKOUT_SESSION_ID}
  cancelUrl: string;
  expiresAt: Date;
}): Promise<StripeSession> {
  if (integrationsMock()) {
    const id = `cs_mock_${randomUUID()}`;
    const origin = new URL(input.cancelUrl).origin;
    const url =
      `${origin}/api/payments/mock/checkout?provider=stripe&id=${encodeURIComponent(id)}` +
      `&success=${encodeURIComponent(input.successUrl.replace("{CHECKOUT_SESSION_ID}", id))}&cancel=${encodeURIComponent(input.cancelUrl)}`;
    mockLog({ type: "stripe_checkout_created", id, account: input.account, amount: input.amount, currency: input.currency, name: input.name });
    return { id, url, paid: false, status: "open", paymentIntent: null };
  }
  const s = await stripe("/checkout/sessions", {
    account: input.account,
    idempotencyKey: `calbuz-checkout-${input.paymentId}`,
    params: {
      mode: "payment",
      line_items: {
        0: {
          quantity: 1,
          price_data: { currency: input.currency.toLowerCase(), unit_amount: input.amount, product_data: { name: input.name, description: input.description } },
        },
      },
      customer_email: input.email ?? undefined,
      client_reference_id: input.bookingId,
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      expires_at: Math.floor(input.expiresAt.getTime() / 1000),
      metadata: { calbuz_payment_id: input.paymentId, calbuz_booking_id: input.bookingId },
      payment_intent_data: { description: input.description, metadata: { calbuz_payment_id: input.paymentId, calbuz_booking_id: input.bookingId } },
    },
  });
  return toSession(s);
}

export async function getSession(account: string, id: string): Promise<StripeSession> {
  if (integrationsMock()) {
    const paid = mockLines().some((l) => l.type === "mock_paid" && l.id === id);
    return { id, url: null, paid, status: paid ? "complete" : "open", paymentIntent: paid ? `pi_mock_${id.slice(-8)}` : null };
  }
  return toSession(await stripe(`/checkout/sessions/${encodeURIComponent(id)}`, { account }));
}

export function sessionFromEvent(obj: Json): StripeSession {
  return toSession(obj);
}

/** Closes an open session so it can't be paid as well as another one. Best effort. */
export async function expireSession(account: string, id: string): Promise<void> {
  if (integrationsMock()) return void mockLog({ type: "stripe_checkout_expired", id });
  try {
    await stripe(`/checkout/sessions/${encodeURIComponent(id)}/expire`, { method: "POST", account });
  } catch {
    // Already complete or expired.
  }
}

/* ---------- Webhooks ---------- */

/**
 * Checks Stripe's signature header (t=…,v1=…) over the raw body: HMAC-SHA256
 * with the endpoint secret, within five minutes.
 */
export function verifyStripeSignature(raw: string, header: string | null, secret: string, now = Date.now()): boolean {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v ?? "");
  if (!t || !sigs.length || Math.abs(now / 1000 - Number(t)) > 300) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex"));
  return sigs.some((s) => {
    const got = Buffer.from(s);
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}
