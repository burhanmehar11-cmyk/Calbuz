import type { Metadata } from "next";
import { Suspense } from "react";
import { headers } from "next/headers";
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
import { billingMissingSetup, checkoutOrigin, clientConfig, describePriceProblem, PLAN_NAME, planPrices, type PlanPrice } from "@/server/billing/paddle";
import { livePlans } from "@/server/site-content";
import { adminEmails } from "@/server/staff";
import { PLANS } from "@/lib/plans";
import { onTrial } from "@/lib/access";
import { openBillingPortal, startTrial } from "./actions";
import { PlanPicker } from "./plan-picker";

export const metadata: Metadata = { title: "Plan & billing" };

async function Billing({ searchParams }: { searchParams: PageProps<"/app/settings/billing">["searchParams"] }) {
  const sp = await searchParams;
  const ctx = await requireBusiness();
  const { user } = ctx;
  let business = ctx.business;
  if (sp.checkout === "done" && business.plan === "free") {
    // Back from checkout: the webhook may not have arrived yet.
    await syncAfterCheckout(business);
    business = (await requireBusinessFresh()) ?? business;
  }
  const tz = business.timezone;
  const missing = billingMissingSetup();
  let prices: PlanPrice[] = [];
  let problem: string | null = null;
  if (!missing.length) {
    try {
      prices = await planPrices();
      problem = describePriceProblem(null, prices);
    } catch (e) {
      problem = describePriceProblem(e);
    }
  }
  // The plans always show: a price Paddle didn't give comes from the pricing list.
  // Checkout shows the final price.
  const shown = (["pro", "team"] as const).flatMap((plan) =>
    (["month", "year"] as const).map((interval) => {
      const p = prices.find((x) => x.plan === plan && x.interval === interval);
      if (p) return { plan, interval, label: formatMoney(p.amountMinor, p.currency) };
      const monthly = PLANS.find((x) => x.name.toLowerCase() === plan)!.monthly;
      return { plan, interval, label: formatMoney((interval === "year" ? monthly * 10 : monthly) * 100, "USD") };
    }),
  );
  const isAdmin = adminEmails().has(user.email.toLowerCase());
  const h = await headers();
  const elsewhere = checkoutOrigin(h.get("x-forwarded-host") ?? h.get("host") ?? "");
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
      {sp.card === "updated" ? (
        <p role="status" className="rounded-[12px] border border-success/40 bg-success/10 p-3 text-sm font-semibold" data-testid="card-updated">
          Your payment method is updated. You can switch plan now.
        </p>
      ) : null}
      {sp.portal === "failed" ? (
        <p role="alert" className="rounded-[12px] border border-alert/40 bg-alert/5 p-3 text-sm">
          The billing portal couldn’t open. Please try again, or use the link in your Paddle receipt email.
        </p>
      ) : null}

      {business.brandOf ? (
        <p role="status" className="rounded-[12px] border border-line bg-tint p-3 text-sm font-semibold" data-testid="brand-plan">
          This brand uses the plan of your main workspace. Switch to it to change the plan.
        </p>
      ) : null}
      <section className="card flex flex-wrap items-center gap-4 p-5" data-testid="current-plan">
        <span className="inline-flex size-11 items-center justify-center rounded-[12px] bg-tint text-brand">
          <CreditCard size={21} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted">Your plan</p>
          <p className="text-xl font-bold">
            {onTrial(business) ? "Pro trial" : PLAN_NAME[business.plan]}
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
          ) : business.plan !== "free" && !live && !business.brandOf ? (
            <p className="mt-1 text-sm text-muted" data-testid="plan-for-life">
              Free for life, a gift from CalBuz. No payment, no renewal, and every future update included.
            </p>
          ) : business.plan === "free" && !onTrial(business) ? (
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

      {business.plan === "free" && !business.paddleSubscriptionId && !business.brandOf && (
        <section className="card flex flex-wrap items-center justify-between gap-4 p-5">
          {onTrial(business) ? (
            <p role="status">Pro trial active through {formatLongDate(business.trialEndsAt!, tz)}. You’ll return to Free automatically unless you subscribe.</p>
          ) : business.trialEndsAt ? (
            <p>Your Pro trial has ended. Your saved Pro settings will be available when you upgrade.</p>
          ) : <>
            <div><h2 className="font-bold">Try Pro free for one month</h2>
              <p className="text-sm text-muted">No credit card or automatic charge. Return to Free when the trial ends.</p></div>
            <form action={startTrial}><button className="btn-primary btn-sm">Start free trial</button></form>
          </>}
        </section>
      )}
      {problem && isAdmin ? (
        <p role="status" className="rounded-[12px] border border-alert/40 bg-alert/5 p-3 text-sm" data-testid="billing-admin-note">
          <span className="font-semibold">Only CalBuz admins see this:</span> {problem.replace(/\.?$/, ".")} Details in Admin → Billing.
        </p>
      ) : null}

      {business.brandOf || (business.plan !== "free" && !live) ? null : missing.length ? (
        <section className="card p-5 text-sm" data-testid="billing-unavailable">
          <p className="font-semibold">Paid plans are coming soon.</p>
          <p className="mt-1 text-muted">
            Everything in Free keeps working in the meantime. See{" "}
            <Link href="/#pricing" className="font-semibold text-brand">
              pricing
            </Link>
            .
          </p>
        </section>
      ) : (
        <PlanPicker
          plans={livePlans()}
          prices={shown}
          current={current}
          currentInterval={live ? interval : null}
          suggested={sp.plan === "pro" || sp.plan === "team" ? sp.plan : null}
          suggestedInterval={sp.interval === "month" || sp.interval === "year" ? sp.interval : null}
          live={live}
          locked={live && !!ends}
          paddle={clientConfig()}
          checkoutAt={elsewhere ? `${elsewhere}/app/settings/billing` : null}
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
