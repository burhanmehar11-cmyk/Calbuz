import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Paddle Billing: CalBuz's own plans (Pro and Team). Paddle is the Merchant
 * of Record: it runs checkout, takes the money, charges tax and handles
 * refunds; CalBuz only follows the subscription to set the business's plan.
 *
 * Settings (where CalBuz is hosted):
 *   PADDLE_API_KEY          server API key (pdl_sdbx_apikey_… in sandbox, pdl_live_apikey_… live)
 *   PADDLE_CLIENT_TOKEN     client-side token (test_… or live_…); NEXT_PUBLIC_PADDLE_CLIENT_TOKEN also works
 *   PADDLE_WEBHOOK_SECRET   the notification destination's secret key (pdl_ntfset_…)
 *   PADDLE_ENV              optional: sandbox | production (else read from the token)
 *   PADDLE_PRICE_PRO_MONTHLY, PADDLE_PRICE_PRO_YEARLY, PADDLE_PRICE_TEAM_MONTHLY, PADDLE_PRICE_TEAM_YEARLY
 *                           optional price ids (pri_…); without them, active prices whose product
 *                           name has "Pro" or "Team" are used, by billing cycle.
 * With INTEGRATIONS_MOCK=1 nothing calls Paddle (see the mock checkout route).
 */

export type PaidPlan = "pro" | "team";
export type Interval = "month" | "year";
/** The value stored in businesses.plan for each plan. */
export const PLAN_COLUMN = { pro: "starter", team: "business" } as const;
export const PLAN_NAME = { free: "Free", starter: "Pro", business: "Team" } as const;

export function billingMock(): boolean {
  return process.env.INTEGRATIONS_MOCK === "1";
}

const env = (k: string) => process.env[k]?.trim() || "";
const clientTokenValue = () => env("PADDLE_CLIENT_TOKEN") || env("NEXT_PUBLIC_PADDLE_CLIENT_TOKEN");

export function paddleSandbox(): boolean {
  const e = env("PADDLE_ENV").toLowerCase();
  if (e) return e !== "production" && e !== "live";
  return clientTokenValue().startsWith("test_") || env("PADDLE_API_KEY").includes("_sdbx_");
}

/** Settings still missing for billing to work (none in mock mode). */
export function billingMissingSetup(): string[] {
  if (billingMock()) return [];
  return [
    env("PADDLE_API_KEY") ? null : "PADDLE_API_KEY",
    clientTokenValue() ? null : "PADDLE_CLIENT_TOKEN",
    env("PADDLE_WEBHOOK_SECRET") ? null : "PADDLE_WEBHOOK_SECRET",
  ].filter((x): x is string => !!x);
}

/** What the browser needs to open Paddle checkout. */
export function clientConfig(): { token: string; sandbox: boolean; mock: boolean } {
  return { token: billingMock() ? "mock" : clientTokenValue(), sandbox: paddleSandbox(), mock: billingMock() };
}

/**
 * Live Paddle checkout only opens on the website approved in Paddle. When the
 * page is open on another address (the vercel.app one), the origin to send
 * the owner to instead; null when this address is fine.
 */
export function checkoutOrigin(host: string): string | null {
  if (billingMock() || paddleSandbox() || !host || /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return null;
  const fromEnv = env("APP_URL").replace(/\/$/, "");
  const target = fromEnv || (host === "calbuz.vercel.app" ? "https://www.calbuz.com" : "");
  if (!target) return null;
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return null;
  }
  const bare = (h: string) => h.toLowerCase().replace(/^www\./, "");
  return bare(url.host) === bare(host) ? null : url.origin;
}

export class PaddleError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const base = paddleSandbox() ? "https://sandbox-api.paddle.com" : "https://api.paddle.com";
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env("PADDLE_API_KEY")}`,
      "Content-Type": "application/json",
      "Paddle-Version": "1",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { data?: T; error?: { code?: string; detail?: string } };
  if (!res.ok) throw new PaddleError(json.error?.detail || `Paddle answered ${res.status}`, res.status, json.error?.code);
  return json.data as T;
}

/* ---------- Prices ---------- */

export interface PlanPrice {
  plan: PaidPlan;
  interval: Interval;
  priceId: string;
  /** In the currency's minor units, as Paddle gives it (cents). */
  amountMinor: number;
  currency: string;
}

interface PaddlePrice {
  id: string;
  status: string;
  product_id?: string;
  name?: string | null;
  description?: string | null;
  billing_cycle: { interval: string; frequency: number } | null;
  unit_price: { amount: string; currency_code: string };
  product?: { name: string; status?: string };
}

const ENV_PRICE: Record<PaidPlan, Record<Interval, string>> = {
  pro: { month: "PADDLE_PRICE_PRO_MONTHLY", year: "PADDLE_PRICE_PRO_YEARLY" },
  team: { month: "PADDLE_PRICE_TEAM_MONTHLY", year: "PADDLE_PRICE_TEAM_YEARLY" },
};

const MOCK_PRICES: PlanPrice[] = [
  { plan: "pro", interval: "month", priceId: "pri_mock_pro_month", amountMinor: 800, currency: "USD" },
  { plan: "pro", interval: "year", priceId: "pri_mock_pro_year", amountMinor: 8000, currency: "USD" },
  { plan: "team", interval: "month", priceId: "pri_mock_team_month", amountMinor: 1600, currency: "USD" },
  { plan: "team", interval: "year", priceId: "pri_mock_team_year", amountMinor: 16000, currency: "USD" },
];

/** Which plan a product name is for ("CalBuz Team" → team). */
export function planFromProductName(name: string): PaidPlan | null {
  const n = name.toLowerCase();
  if (/\b(teams?|business)\b/.test(n)) return "team";
  if (/\b(pro|professional|starter)\b/.test(n)) return "pro";
  return null;
}

/** The plan a price is for: its product's name first, then the price's own name or description. */
function planOfListedPrice(p: PaddlePrice): PaidPlan | null {
  return planFromProductName(p.product?.name ?? "") ?? planFromProductName(p.name ?? "") ?? planFromProductName(p.description ?? "");
}

/** Picks each plan and billing cycle's price from Paddle's list; set price ids win. */
export function choosePrices(list: PaddlePrice[], fixed: Partial<Record<string, string>> = {}): PlanPrice[] {
  const out: PlanPrice[] = [];
  for (const plan of ["pro", "team"] as const) {
    for (const interval of ["month", "year"] as const) {
      const wanted = fixed[ENV_PRICE[plan][interval]];
      const match = wanted
        ? list.find((p) => p.id === wanted)
        : list.find(
            (p) =>
              p.status === "active" &&
              p.billing_cycle?.interval === interval &&
              p.billing_cycle.frequency === 1 &&
              planOfListedPrice(p) === plan,
          );
      if (match) {
        out.push({
          plan,
          interval,
          priceId: match.id,
          amountMinor: Number(match.unit_price.amount),
          currency: match.unit_price.currency_code,
        });
      }
    }
  }
  return out;
}

let priceCache: { at: number; prices: PlanPrice[] } | null = null;

const fixedPriceIds = () =>
  Object.fromEntries(Object.values(ENV_PRICE).flatMap((m) => Object.values(m).map((k) => [k, env(k)]))) as Record<string, string>;

/**
 * Paddle's active prices with their product's name. Keys made with narrow
 * permissions may refuse the product include, so fall back to the prices
 * alone (names from the products list when allowed, else the price's own
 * name and description), and to the price ids set in the settings.
 */
async function listPrices(): Promise<PaddlePrice[]> {
  try {
    return await api<PaddlePrice[]>("GET", "/prices?status=active&include=product&per_page=200");
  } catch (first) {
    if (!(first instanceof PaddleError) || first.status >= 500 || first.status === 401) throw first;
    console.error("[billing] prices with products refused, trying prices alone:", first.status, first.code, first.message);
    let list: PaddlePrice[];
    try {
      list = await api<PaddlePrice[]>("GET", "/prices?status=active&per_page=200");
    } catch (second) {
      const ids = [...new Set(Object.values(fixedPriceIds()).filter(Boolean))];
      if (!ids.length) throw second;
      const one = await Promise.all(ids.map((id) => api<PaddlePrice>("GET", `/prices/${encodeURIComponent(id)}`).catch(() => null)));
      list = one.filter((p): p is PaddlePrice => !!p);
      if (!list.length) throw second;
      return list;
    }
    try {
      const products = await api<{ id: string; name: string }[]>("GET", "/products?status=active&per_page=200");
      const names = new Map(products.map((p) => [p.id, p.name]));
      return list.map((p) => (p.product_id && names.has(p.product_id) ? { ...p, product: { name: names.get(p.product_id)! } } : p));
    } catch {
      return list;
    }
  }
}

/** The four plan prices (fewer if some aren't set up in Paddle), cached for five minutes. */
export async function planPrices(): Promise<PlanPrice[]> {
  if (billingMock()) return MOCK_PRICES;
  if (billingMissingSetup().length) return [];
  if (priceCache && Date.now() - priceCache.at < 5 * 60_000) return priceCache.prices;
  let list: PaddlePrice[];
  try {
    list = await listPrices();
  } catch (e) {
    console.error(
      `[billing] Paddle prices failed (${paddleSandbox() ? "sandbox" : "live"})`,
      e instanceof PaddleError ? `${e.status} ${e.code ?? ""} ${e.message}` : e,
    );
    throw e;
  }
  const prices = choosePrices(list, fixedPriceIds());
  // Only a full set is kept for long: a missing plan is looked up again soon.
  priceCache = { at: prices.length === 4 ? Date.now() : Date.now() - 4 * 60_000, prices };
  return prices;
}

/** Why the prices can't be used, in words for the CalBuz admin; null when all four are there. */
export function describePriceProblem(e: unknown, found: PlanPrice[] = []): string | null {
  if (e instanceof PaddleError) return `Paddle answered ${e.status}${e.code ? ` (${e.code})` : ""}: ${e.message}`;
  if (e) return `Couldn't reach Paddle: ${e instanceof Error ? e.message : String(e)}`;
  const missing = (["pro", "team"] as const)
    .flatMap((plan) => (["month", "year"] as const).map((interval) => ({ plan, interval })))
    .filter((w) => !found.some((p) => p.plan === w.plan && p.interval === w.interval))
    .map((w) => `${w.plan === "pro" ? "Pro" : "Team"} ${w.interval === "month" ? "monthly" : "yearly"}`);
  return missing.length
    ? `No active Paddle price found for ${missing.join(", ")}. Name the products "Pro" and "Team" with monthly and yearly prices, or set PADDLE_PRICE_* to the price ids.`
    : null;
}

export async function planOfPrice(priceId: string, productName?: string): Promise<PaidPlan | null> {
  const known = (await planPrices()).find((p) => p.priceId === priceId);
  return known?.plan ?? (productName ? planFromProductName(productName) : null);
}

/* ---------- Customers, checkout, plan changes, portal ---------- */

/** The Paddle customer for this email: made once, or found if Paddle already has one. */
export async function ensureCustomer(email: string, name: string): Promise<string> {
  if (billingMock()) return `ctm_mock_${createHmac("sha256", "mock").update(email).digest("hex").slice(0, 12)}`;
  try {
    const c = await api<{ id: string }>("POST", "/customers", { email, name: name.slice(0, 100) || undefined });
    return c.id;
  } catch (e) {
    if (!(e instanceof PaddleError) || e.code !== "customer_already_exists") throw e;
    const id = e.message.match(/ctm_[a-z0-9]+/i)?.[0];
    if (id) return id;
    const found = await api<{ id: string }[]>("GET", `/customers?email=${encodeURIComponent(email)}`);
    if (!found[0]) throw e;
    return found[0].id;
  }
}

/** A checkout for one plan, opened in the browser with Paddle.js. custom_data ties it to the business. */
export async function createCheckout(customerId: string, priceId: string, businessId: string): Promise<string> {
  if (billingMock()) {
    const id = `txn_mock_${randomBytes(6).toString("hex")}`;
    mockTransactions().set(id, { customerId, priceId, businessId });
    return id;
  }
  const t = await api<{ id: string }>("POST", "/transactions", {
    items: [{ price_id: priceId, quantity: 1 }],
    customer_id: customerId,
    custom_data: { business_id: businessId },
    collection_mode: "automatic",
  });
  return t.id;
}

export interface PaddleSubscription {
  id: string;
  status: string;
  customer_id: string;
  custom_data?: Record<string, unknown> | null;
  items: { price: { id: string; product_id?: string; billing_cycle?: { interval: string } | null }; product?: { name: string } }[];
  billing_cycle?: { interval: string; frequency: number } | null;
  current_billing_period?: { starts_at: string; ends_at: string } | null;
  scheduled_change?: { action: string; effective_at: string } | null;
  updated_at?: string;
}

/** Moves a live subscription to another plan or cycle, charging or crediting the difference now. */
export async function changeSubscription(subscriptionId: string, priceId: string): Promise<PaddleSubscription> {
  if (billingMock()) {
    const sub = mockSubscriptions().get(subscriptionId);
    if (!sub) throw new PaddleError("Unknown mock subscription", 404);
    // Tests: a declined saved card, as Paddle answers it.
    if (process.env.BILLING_MOCK_DECLINE === "1") throw new PaddleError("Payment declined.", 400, "subscription_payment_declined");
    sub.priceId = priceId;
    return mockSubscriptionData(subscriptionId, sub, "active", false);
  }
  return api<PaddleSubscription>("PATCH", `/subscriptions/${encodeURIComponent(subscriptionId)}`, {
    items: [{ price_id: priceId, quantity: 1 }],
    proration_billing_mode: "prorated_immediately",
  });
}

/** Payment failures Paddle reports when a plan change can't be charged to the saved payment method. */
export const DECLINE_CODES = new Set(["subscription_payment_declined", "subscription_update_when_past_due", "transaction_payment_method_change_failed"]);

/**
 * A Paddle transaction that, opened in Paddle.js, lets the customer replace the
 * subscription's payment method. Null in mock mode (the portal stands in).
 */
export async function paymentMethodUpdate(subscriptionId: string): Promise<string | null> {
  if (billingMock()) return null;
  const t = await api<{ id: string }>("GET", `/subscriptions/${encodeURIComponent(subscriptionId)}/update-payment-method-transaction`);
  return t.id;
}

export async function getSubscription(subscriptionId: string): Promise<PaddleSubscription> {
  return api<PaddleSubscription>("GET", `/subscriptions/${encodeURIComponent(subscriptionId)}`);
}

/** The customer's subscriptions that still count (to recover after checkout if a webhook is late). */
export async function customerSubscriptions(customerId: string): Promise<PaddleSubscription[]> {
  if (billingMock()) return [];
  return api<PaddleSubscription[]>(
    "GET",
    `/subscriptions?customer_id=${encodeURIComponent(customerId)}&status=active,trialing,past_due,paused&per_page=50`,
  );
}

/** Paddle's customer portal: invoices, payment method, cancel. Returns where to send the owner. */
export async function portalUrl(customerId: string, subscriptionId: string | null, origin: string): Promise<string> {
  if (billingMock()) return `${origin}/api/billing/mock-checkout?portal=${encodeURIComponent(subscriptionId ?? "")}`;
  const s = await api<{ urls: { general: { overview: string }; subscriptions?: { id: string; cancel_subscription: string }[] } }>(
    "POST",
    `/customers/${encodeURIComponent(customerId)}/portal-sessions`,
    subscriptionId ? { subscription_ids: [subscriptionId] } : {},
  );
  return s.urls.general.overview;
}

/* ---------- Webhooks ---------- */

/**
 * Checks the Paddle-Signature header ("ts=…;h1=…"): an HMAC-SHA256 of
 * "ts:body" with the destination's secret, at most five minutes old.
 */
export function verifyPaddleSignature(raw: string, header: string | null, secret: string, now = Date.now()): boolean {
  if (!header || !secret) return false;
  const parts = header.split(";").map((p) => p.split("="));
  const ts = parts.find(([k]) => k === "ts")?.[1];
  const sigs = parts.filter(([k]) => k === "h1").map(([, v]) => v);
  if (!ts || !/^\d+$/.test(ts) || !sigs.length) return false;
  if (Math.abs(now / 1000 - Number(ts)) > 300) return false;
  const want = createHmac("sha256", secret).update(`${ts}:${raw}`).digest();
  return sigs.some((s) => {
    const got = Buffer.from(s, "hex");
    return got.length === want.length && timingSafeEqual(got, want);
  });
}

export function signPaddleBody(raw: string, secret: string, ts = Math.floor(Date.now() / 1000)): string {
  return `ts=${ts};h1=${createHmac("sha256", secret).update(`${ts}:${raw}`).digest("hex")}`;
}

/* ---------- Mock (INTEGRATIONS_MOCK=1) ---------- */

type MockTxn = { customerId: string; priceId: string; businessId: string };
function mockTransactions(): Map<string, MockTxn> {
  const g = globalThis as unknown as { calbuzMockPaddle?: Map<string, MockTxn> };
  return (g.calbuzMockPaddle ??= new Map());
}
export function mockTransaction(id: string): MockTxn | undefined {
  return mockTransactions().get(id);
}

export type MockSub = MockTxn & { endsAt: string };
export function mockSubscriptions(): Map<string, MockSub> {
  const g = globalThis as unknown as { calbuzMockPaddleSubs?: Map<string, MockSub> };
  return (g.calbuzMockPaddleSubs ??= new Map());
}

/** A subscription as Paddle's webhooks and API describe it, for the mock. */
export function mockSubscriptionData(id: string, s: MockSub, status: string, cancel: boolean): PaddleSubscription {
  const interval = s.priceId.endsWith("year") ? "year" : "month";
  return {
    id,
    status,
    customer_id: s.customerId,
    custom_data: { business_id: s.businessId },
    items: [{ price: { id: s.priceId, billing_cycle: { interval } } }],
    billing_cycle: { interval, frequency: 1 },
    current_billing_period: { starts_at: new Date().toISOString(), ends_at: s.endsAt },
    scheduled_change: cancel ? { action: "cancel", effective_at: s.endsAt } : null,
  };
}

/* ---------- Connection check (admin console) ---------- */

/** The shape of a key, never the key: "pdl_live_apikey_…", "test_…". */
function keyShape(v: string): string {
  if (!v) return "not set";
  const m = v.match(/^(pdl_(?:sdbx|live)_[a-z]+_|test_|live_|pdl_ntfset_)/);
  return m ? `${m[1]}…` : "set (unrecognised format)";
}

export interface PaddleCheck {
  environment: "sandbox" | "live";
  environmentFrom: string;
  apiKey: string;
  clientToken: string;
  webhookSecret: string;
  /** Keys that look like they come from different environments. */
  mismatch: string | null;
  ok: boolean;
  error: string | null;
  pricesSeen: number;
  matched: PlanPrice[];
}

/** Asks Paddle for the prices once and reports what happened, for the admin console. */
export async function checkPaddle(): Promise<PaddleCheck> {
  const api = env("PADDLE_API_KEY");
  const token = clientTokenValue();
  const sandbox = paddleSandbox();
  const keySandbox = api.includes("_sdbx_") ? true : api.includes("_live_") ? false : null;
  const tokenSandbox = token.startsWith("test_") ? true : token.startsWith("live_") ? false : null;
  const parts = [
    keySandbox !== null && keySandbox !== sandbox ? `the API key is a ${keySandbox ? "sandbox" : "live"} key` : null,
    tokenSandbox !== null && tokenSandbox !== sandbox ? `the client token is a ${tokenSandbox ? "sandbox" : "live"} token` : null,
  ].filter(Boolean);
  const out: PaddleCheck = {
    environment: sandbox ? "sandbox" : "live",
    environmentFrom: env("PADDLE_ENV") ? "PADDLE_ENV" : token ? "the client token" : api ? "the API key" : "default",
    apiKey: keyShape(api),
    clientToken: keyShape(token),
    webhookSecret: keyShape(env("PADDLE_WEBHOOK_SECRET")),
    mismatch: parts.length ? `CalBuz is using ${sandbox ? "sandbox" : "live"}, but ${parts.join(" and ")}.` : null,
    ok: false,
    error: null,
    pricesSeen: 0,
    matched: [],
  };
  if (billingMock()) return { ...out, ok: true, matched: MOCK_PRICES, pricesSeen: MOCK_PRICES.length };
  if (!api) return { ...out, error: "PADDLE_API_KEY is not set (redeploy after adding it)." };
  try {
    const list = await listPrices();
    const fixed = fixedPriceIds();
    const matched = choosePrices(list, fixed);
    priceCache = null;
    return { ...out, ok: true, pricesSeen: list.length, matched };
  } catch (e) {
    const msg =
      e instanceof PaddleError
        ? `Paddle answered ${e.status}${e.code ? ` (${e.code})` : ""}: ${e.message}`
        : `Couldn't reach Paddle: ${e instanceof Error ? e.message : String(e)}`;
    return { ...out, error: msg };
  }
}
