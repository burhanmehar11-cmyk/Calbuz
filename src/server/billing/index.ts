import "server-only";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { businesses, paddleEvents, type Business, type User } from "@/db/schema";
import { recordEventSafe } from "../activity";
import { syncBrandPlans } from "../brands";
import {
  billingMissingSetup,
  changeSubscription,
  createCheckout,
  customerSubscriptions,
  DECLINE_CODES,
  describePriceProblem,
  ensureCustomer,
  PaddleError,
  paymentMethodUpdate,
  planOfPrice,
  planPrices,
  PLAN_COLUMN,
  portalUrl,
  type Interval,
  type PaddleSubscription,
  type PaidPlan,
  type PlanPrice,
} from "./paddle";

/** Subscription states in which the business keeps its paid plan (past_due: Paddle is retrying the card). */
const LIVE = new Set(["active", "trialing", "past_due"]);

export function hasLiveSubscription(b: Pick<Business, "paddleSubscriptionId" | "subscriptionStatus">): boolean {
  return !!b.paddleSubscriptionId && LIVE.has(b.subscriptionStatus ?? "");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function businessForSubscription(sub: PaddleSubscription): Promise<Business | undefined> {
  const tagged = sub.custom_data?.business_id;
  if (typeof tagged === "string" && UUID.test(tagged)) {
    const b = await db.query.businesses.findFirst({ where: eq(businesses.id, tagged) });
    // The tag comes from our own server-made checkout; the customer must match too when we know it.
    if (b && (!b.paddleCustomerId || b.paddleCustomerId === sub.customer_id)) return b;
  }
  return db.query.businesses.findFirst({
    where: or(eq(businesses.paddleSubscriptionId, sub.id), eq(businesses.paddleCustomerId, sub.customer_id)),
  });
}

/**
 * Sets the business's plan from a Paddle subscription as it was at
 * `occurredAt`. Older states than the one held are ignored, and a cancelled
 * old subscription doesn't downgrade a business that has a newer one.
 */
export async function applySubscription(sub: PaddleSubscription, occurredAt: Date): Promise<Business | null> {
  const b = await businessForSubscription(sub);
  if (!b) return null;
  if (b.paddleSubscriptionId && b.paddleSubscriptionId !== sub.id && !LIVE.has(sub.status) && hasLiveSubscription(b)) return b;
  const item = sub.items[0];
  const paid: PaidPlan | null = item ? await planOfPrice(item.price.id, item.product?.name) : null;
  const plan = LIVE.has(sub.status) && paid ? PLAN_COLUMN[paid] : "free";
  const interval = sub.billing_cycle?.interval ?? item?.price.billing_cycle?.interval ?? null;
  const cancelAt = sub.scheduled_change?.action === "cancel" ? new Date(sub.scheduled_change.effective_at) : null;
  const [updated] = await db
    .update(businesses)
    .set({
      plan,
      paddleCustomerId: sub.customer_id,
      paddleSubscriptionId: sub.id,
      subscriptionStatus: sub.status,
      billingInterval: interval === "month" || interval === "year" ? interval : null,
      currentPeriodEnd: sub.current_billing_period?.ends_at ? new Date(sub.current_billing_period.ends_at) : null,
      cancelAt,
      subscriptionEventAt: occurredAt,
    })
    .where(and(eq(businesses.id, b.id), or(isNull(businesses.subscriptionEventAt), lt(businesses.subscriptionEventAt, occurredAt))))
    .returning();
  if (updated) await syncBrandPlans(db, updated.id, updated.plan);
  if (updated && updated.plan !== b.plan) {
    await recordEventSafe({
      key: "billing.plan_changed",
      category: "billing",
      businessId: b.id,
      actor: { type: "system", id: "paddle" },
      channel: "api",
      result: "ok",
      metadata: { from: b.plan, to: updated.plan, status: sub.status },
    });
  }
  return updated ?? b;
}

interface PaddleEvent {
  event_id: string;
  event_type: string;
  occurred_at: string;
  data: Record<string, unknown>;
}

/** One verified webhook. Retries of an event already handled do nothing. */
export async function handlePaddleEvent(event: PaddleEvent): Promise<void> {
  if (!event?.event_id || !event.event_type || !event.data) return;
  const seen = await db.query.paddleEvents.findFirst({ where: eq(paddleEvents.eventId, event.event_id) });
  if (seen) return;
  const occurredAt = new Date(event.occurred_at);
  let businessId: string | null = null;

  if (event.event_type.startsWith("subscription.")) {
    const b = await applySubscription(event.data as unknown as PaddleSubscription, occurredAt);
    businessId = b?.id ?? null;
  } else if (event.event_type === "transaction.completed" || event.event_type === "transaction.payment_failed") {
    const t = event.data as {
      id: string;
      customer_id?: string;
      custom_data?: Record<string, unknown> | null;
      currency_code?: string;
      details?: { totals?: { grand_total?: string } };
    };
    const tagged = typeof t.custom_data?.business_id === "string" && UUID.test(t.custom_data.business_id) ? t.custom_data.business_id : null;
    const b = tagged
      ? await db.query.businesses.findFirst({ where: eq(businesses.id, tagged) })
      : t.customer_id
        ? await db.query.businesses.findFirst({ where: eq(businesses.paddleCustomerId, t.customer_id) })
        : undefined;
    businessId = b?.id ?? null;
    // CalBuz revenue (a plan payment), never a host's client payment.
    await recordEventSafe({
      key: event.event_type === "transaction.completed" ? "billing.payment_received" : "billing.payment_failed",
      category: "billing",
      businessId,
      actor: { type: "system", id: "paddle" },
      channel: "api",
      result: event.event_type === "transaction.completed" ? "ok" : "failed",
      target: { type: "paddle_transaction", id: t.id },
      metadata: { currency: t.currency_code ?? null, amount_minor: Number(t.details?.totals?.grand_total ?? 0) || 0 },
    });
  }
  await db
    .insert(paddleEvents)
    .values({ eventId: event.event_id, eventType: event.event_type, occurredAt, businessId })
    .onConflictDoNothing();
}

/** detail: what went wrong with Paddle, shown only to CalBuz's own admins. */
export type CheckoutResult =
  | { transactionId: string }
  | { changed: true }
  | { error: string; detail?: string | null }
  /** The saved card was declined: nothing changed. updateTransactionId opens Paddle's card form (null: use the portal). */
  | { declined: true; error: string; updateTransactionId: string | null };

/**
 * Starts buying a plan. A business with a live subscription moves to the new
 * plan or cycle at once (prorated); otherwise a checkout is made for Paddle.js.
 */
export async function startPlanCheckout(business: Business, user: User, plan: PaidPlan, interval: Interval): Promise<CheckoutResult> {
  if (billingMissingSetup().length) return { error: "Billing isn’t set up yet. Please try again later." };
  let prices: PlanPrice[];
  try {
    prices = await planPrices();
  } catch (e) {
    return { error: "Checkout couldn’t open: Paddle didn’t answer. Please try again in a minute.", detail: describePriceProblem(e) };
  }
  const price = prices.find((p) => p.plan === plan && p.interval === interval);
  if (!price) return { error: "That plan can’t be bought just yet. Please try again later.", detail: describePriceProblem(null, prices) };
  try {
    if (hasLiveSubscription(business)) {
      if (business.plan === PLAN_COLUMN[plan] && business.billingInterval === interval) return { error: "You’re already on this plan." };
      try {
        const sub = await changeSubscription(business.paddleSubscriptionId!, price.priceId);
        await applySubscription(sub, new Date());
        return { changed: true };
      } catch (e) {
        if (!(e instanceof PaddleError) || !DECLINE_CODES.has(e.code ?? "")) throw e;
        console.warn("[billing] plan change declined", e.code);
        let updateTransactionId: string | null = null;
        try {
          updateTransactionId = await paymentMethodUpdate(business.paddleSubscriptionId!);
        } catch (u) {
          console.error("[billing] payment method update unavailable", u instanceof PaddleError ? `${u.status} ${u.code}` : u);
        }
        return {
          declined: true,
          error: "Your card on file was declined, so your plan wasn’t changed and nothing was charged. Update your payment method, then switch again.",
          updateTransactionId,
        };
      }
    }
    let customerId = business.paddleCustomerId;
    if (!customerId) {
      customerId = await ensureCustomer(user.email, user.name);
      await db.update(businesses).set({ paddleCustomerId: customerId }).where(eq(businesses.id, business.id));
    }
    return { transactionId: await createCheckout(customerId, price.priceId, business.id) };
  } catch (e) {
    console.error("[billing] checkout failed", e instanceof PaddleError ? `${e.status} ${e.code} ${e.message}` : e);
    return { error: "Checkout couldn’t open. Please try again.", detail: describePriceProblem(e) };
  }
}

/**
 * Back from checkout before the webhook: look the subscription up so the new
 * plan shows at once. Safe to call any time; the webhook stays the source of truth.
 */
export async function syncAfterCheckout(business: Business): Promise<void> {
  if (!business.paddleCustomerId || hasLiveSubscription(business)) return;
  try {
    const subs = await customerSubscriptions(business.paddleCustomerId);
    const mine = subs.find((s) => s.custom_data?.business_id === business.id) ?? subs[0];
    if (mine) await applySubscription(mine, new Date(mine.updated_at ?? Date.now()));
  } catch (e) {
    console.error("[billing] sync failed", e);
  }
}

export async function billingPortal(business: Business, origin: string): Promise<string | null> {
  if (!business.paddleCustomerId) return null;
  try {
    return await portalUrl(business.paddleCustomerId, business.paddleSubscriptionId, origin);
  } catch (e) {
    console.error("[billing] portal failed", e);
    return null;
  }
}
