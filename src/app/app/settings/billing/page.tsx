import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { AlertTriangle, CreditCard, ExternalLink } from "lucide-react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { PageSkeleton } from "@/components/page-header";
import { formatMoney } from "@/lib/money";
import { formatLongDate } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { hasLiveSubscription, syncAfterCheckout } from "@/server/billing";
import { billingMissingSetup, clientConfig, PLAN_NAME, planPrices, type PlanPrice } from "@/server/billing/paddle";
import { openBillingPortal } from "./actions";
import { PlanPicker } from "./plan-picker";

export const metadata: Metadata = { title: "Plan & billing" };

async function Billing({ searchParams }: { searchParams: PageProps<"/app/settings/billing">["searchParams"] }) {
  const sp = await searchParams;
  let { business } = await requireBusiness();
  if (sp.checkout === "done" && business.plan === "free") {
    // Back from checkout: the webhook may not have arrived yet.
    await syncAfterCheckout(business);
    business = (await requireBusinessFresh()) ?? business;
  }
  const tz = business.timezone;
  const missing = billingMissingSetup();
  let prices: PlanPrice[] = [];
  let pricesFailed = false;
  if (!missing.length) {
    try {
      prices = await planPrices();
    } catch (e) {
      console.error("[billing] prices failed", e);
      pricesFailed = true;
    }
  }
  const live = hasLiveSubscription(business);
  const current = business.plan === "starter" ? "pro" : business.plan === "business" ? "team" : "free";
  const interval = business.billingInterval === "month" || business.billingInterval === "year" ? business.billingInterval : null;
  const ends = business.cancelAt ?? null;

  return (
    <div className="space-y-6">
      {sp.checkout === "done" ? (
        <p role="status" className="rounded-[12px] border border-success/40 bg-success/10 p-3 text-sm font-semibold" data-testid="checkout-done">
          {business.plan === "free"
            ? "Thank you! Your payment is being confirmed. Your plan updates here in a moment; refresh the page if it doesn’t."
            : `Thank you! You’re on ${PLAN_NAME[business.plan]}.`}
        </p>
      ) : null}
      {sp.portal === "failed" ? (
        <p role="alert" className="rounded-[12px] border border-alert/40 bg-alert/5 p-3 text-sm">
          The billing portal couldn’t open. Please try again, or use the link in your Paddle receipt email.
        </p>
      ) : null}

      <section className="card flex flex-wrap items-center gap-4 p-5" data-testid="current-plan">
        <span className="inline-flex size-11 items-center justify-center rounded-[12px] bg-tint text-brand">
          <CreditCard size={21} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted">Your plan</p>
          <p className="text-xl font-bold">
            {PLAN_NAME[business.plan]}
            {live && interval ? <span className="text-base font-semibold text-muted"> · {interval === "year" ? "yearly" : "monthly"}</span> : null}
          </p>
          {business.subscriptionStatus === "past_due" ? (
            <p className="mt-1 flex items-center gap-1.5 text-sm text-alert">
              <AlertTriangle size={15} /> Your last payment didn’t go through. Update your card in Manage billing to keep {PLAN_NAME[business.plan]}.
            </p>
          ) : live && ends ? (
            <p className="mt-1 text-sm text-muted">Cancelled. You keep {PLAN_NAME[business.plan]} until {formatLongDate(ends, tz)}, then move to Free.</p>
          ) : live && business.currentPeriodEnd ? (
            <p className="mt-1 text-sm text-muted">Renews on {formatLongDate(business.currentPeriodEnd, tz)}.</p>
          ) : business.plan === "free" ? (
            <p className="mt-1 text-sm text-muted">Free forever. Upgrade to remove the CalBuz badge and more.</p>
          ) : null}
        </div>
        {business.paddleCustomerId ? (
          <form action={openBillingPortal}>
            <button className="btn-secondary btn-sm">
              Manage billing <ExternalLink size={14} />
            </button>
          </form>
        ) : null}
      </section>

      {missing.length || pricesFailed || prices.length === 0 ? (
        <section className="card p-5 text-sm" data-testid="billing-unavailable">
          <p className="font-semibold">{pricesFailed ? "Plans couldn’t load right now." : "Paid plans are coming soon."}</p>
          <p className="mt-1 text-muted">
            {pricesFailed ? "Please try again in a minute." : "Everything in Free keeps working in the meantime."} See{" "}
            <Link href="/#pricing" className="font-semibold text-brand">
              pricing
            </Link>
            .
          </p>
        </section>
      ) : (
        <PlanPicker
          prices={prices.map((p) => ({ plan: p.plan, interval: p.interval, label: formatMoney(p.amountMinor, p.currency) }))}
          current={current}
          currentInterval={live ? interval : null}
          suggested={sp.plan === "pro" || sp.plan === "team" ? sp.plan : null}
          suggestedInterval={sp.interval === "month" || sp.interval === "year" ? sp.interval : null}
          live={live}
          locked={live && !!ends}
          paddle={clientConfig()}
        />
      )}

      <p className="text-center text-xs text-muted">
        Cancel any time in Manage billing. Every payment can be refunded in full within 14 days (
        <Link href="/refunds" className="font-semibold text-brand">
          refund policy
        </Link>
        ).
      </p>
    </div>
  );
}

/** requireBusiness is cached per request; read the row again after a sync. */
async function requireBusinessFresh() {
  const { business } = await requireBusiness();
  return db.query.businesses.findFirst({ where: eq(businesses.id, business.id) });
}

export default function BillingPage(props: PageProps<"/app/settings/billing">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Billing searchParams={props.searchParams} />
    </Suspense>
  );
}
