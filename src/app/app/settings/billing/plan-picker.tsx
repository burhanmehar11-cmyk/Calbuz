"use client";

import { useEffect, useState, useTransition } from "react";
import { Check, Sparkles } from "lucide-react";
import type { PlanInfo } from "@/lib/plans";
import { choosePlan, openBillingPortal } from "./actions";

type Plan = "pro" | "team";
type Interval = "month" | "year";

export interface PriceView {
  plan: Plan;
  interval: Interval;
  /** Formatted, e.g. "$8". */
  label: string;
}

interface PaddleJs {
  Environment: { set(env: "sandbox" | "production"): void };
  Initialize(opts: { token: string; eventCallback?: (e: PaddleEvent) => void }): void;
  Checkout: {
    open(opts: {
      transactionId: string;
      settings?: { displayMode?: "overlay"; successUrl?: string; allowLogout?: boolean; theme?: "light" | "dark" };
    }): void;
  };
}

interface PaddleEvent {
  name?: string;
  type?: string;
  error?: { code?: string; detail?: string } | null;
  data?: { error?: { code?: string; detail?: string } | null } | null;
}

let paddleReady: Promise<PaddleJs> | null = null;
/** The open picker's way to hear about checkout errors (Paddle.js takes one callback, at start). */
let onCheckoutError: ((detail: string) => void) | null = null;

/** Loads Paddle.js once and sets it up with the client-side token. */
function loadPaddle(token: string, sandbox: boolean): Promise<PaddleJs> {
  paddleReady ??= new Promise<PaddleJs>((resolve, reject) => {
    const done = () => {
      const P = (window as unknown as { Paddle?: PaddleJs }).Paddle;
      if (!P) return reject(new Error("Paddle.js didn't load"));
      if (sandbox) P.Environment.set("sandbox");
      P.Initialize({
        token,
        eventCallback: (e) => {
          if ((e.name ?? e.type) !== "checkout.error") return;
          const err = e.error ?? e.data?.error;
          const detail = [err?.code, err?.detail].filter(Boolean).join(": ") || "unknown error";
          console.error("[billing] Paddle checkout error:", detail, e);
          onCheckoutError?.(detail);
        },
      });
      resolve(P);
    };
    const s = document.createElement("script");
    s.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    s.async = true;
    s.onload = done;
    s.onerror = () => {
      paddleReady = null;
      reject(new Error("Paddle.js didn't load"));
    };
    document.head.appendChild(s);
  });
  return paddleReady;
}

/** The paid plans with a monthly/yearly switch; buying opens Paddle's checkout over the page. */
export function PlanPicker({
  plans,
  prices,
  current,
  currentInterval,
  suggested = null,
  suggestedInterval = null,
  live,
  locked = false,
  paddle,
  checkoutAt = null,
}: {
  /** What each plan includes. */
  plans: PlanInfo[];
  prices: PriceView[];
  current: "free" | Plan;
  currentInterval: Interval | null;
  /** The plan and period picked on the pricing section, shown first. */
  suggested?: Plan | null;
  suggestedInterval?: Interval | null;
  /** A subscription is running: picking another plan switches it (prorated). */
  live: boolean;
  /** Cancelled but not ended: Paddle won't change it until the owner keeps it. */
  locked?: boolean;
  paddle: { token: string; sandbox: boolean; mock: boolean };
  /** Checkout only opens on the approved website: buy there instead. */
  checkoutAt?: string | null;
}) {
  const [interval, setCycle] = useState<Interval>(currentInterval ?? suggestedInterval ?? "month");
  const [error, setError] = useState<string | null>(null);
  /** The saved card was declined: a Paddle transaction to replace it (null: the billing portal). */
  const [fixCard, setFixCard] = useState<{ txn: string | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();

  useEffect(() => {
    onCheckoutError = (detail) => setError(`Paddle couldn’t open checkout (${detail}). Please try again, or contact us if it keeps happening.`);
    return () => {
      onCheckoutError = null;
    };
  }, []);

  function buy(plan: Plan) {
    const name = plan === "pro" ? "Pro" : "Team";
    if (checkoutAt) {
      // Paddle only opens checkout on the approved address (another origin); sign in there if needed.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`${checkoutAt}?plan=${plan}&interval=${interval}`);
      return;
    }
    if (live && !window.confirm(`Switch to ${name} (${interval === "year" ? "yearly" : "monthly"})? The difference is charged or credited now.`)) return;
    setError(null);
    setFixCard(null);
    setBusy(plan);
    start(async () => {
      try {
        const r = await choosePlan(plan, interval);
        if ("declined" in r) {
          setError(r.error);
          setFixCard({ txn: r.updateTransactionId });
        } else if ("error" in r) setError("detail" in r && r.detail ? `${r.error} (Admin: ${r.detail})` : r.error);
        else if ("transactionId" in r) {
          if (paddle.mock) {
            // An API route, not a page: a full navigation.
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination
            window.location.assign(`${window.location.origin}/api/billing/mock-checkout?txn=${encodeURIComponent(r.transactionId)}`);
            return;
          }
          const P = await loadPaddle(paddle.token, paddle.sandbox);
          P.Checkout.open({
            transactionId: r.transactionId,
            settings: {
              displayMode: "overlay",
              successUrl: `${window.location.origin}/app/settings/billing?checkout=done`,
              allowLogout: false,
              theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
            },
          });
        }
      } catch {
        setError("Checkout couldn’t open. Check your connection and try again.");
      } finally {
        setBusy(null);
      }
    });
  }

  async function updateCard() {
    if (!fixCard?.txn) return;
    try {
      const P = await loadPaddle(paddle.token, paddle.sandbox);
      P.Checkout.open({
        transactionId: fixCard.txn,
        settings: {
          displayMode: "overlay",
          successUrl: `${window.location.origin}/app/settings/billing?card=updated`,
          allowLogout: false,
          theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
        },
      });
    } catch {
      setError("Paddle couldn’t open. Check your connection and try again.");
    }
  }

  return (
    <div>
      <div className="flex justify-center">
        <div className="inline-flex rounded-full border border-line bg-surface p-1 text-sm font-bold" role="group" aria-label="Billing period">
          {(["month", "year"] as const).map((i) => (
            <button
              key={i}
              type="button"
              aria-pressed={interval === i}
              onClick={() => setCycle(i)}
              className={`rounded-full px-5 py-2 ${interval === i ? "bg-ink text-white" : "text-muted hover:text-ink"}`}
            >
              {i === "month" ? "Monthly" : "Yearly (2 months free)"}
            </button>
          ))}
        </div>
      </div>
      {locked ? (
        <p className="mt-4 text-center text-sm text-muted" data-testid="plan-locked">
          To change plan, first keep your subscription (undo the cancellation) in Manage billing.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-4 text-center text-sm text-alert">
          {error}
        </p>
      ) : null}
      {fixCard ? (
        <div className="mt-3 flex justify-center" data-testid="card-declined">
          {fixCard.txn ? (
            <button type="button" className="btn-primary btn-sm" onClick={updateCard}>
              Update payment method
            </button>
          ) : (
            <form action={openBillingPortal}>
              <button className="btn-primary btn-sm">Update payment method</button>
            </form>
          )}
        </div>
      ) : null}
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {(["pro", "team"] as const).map((plan) => {
          const info = plans.find((p) => p.name.toLowerCase() === plan)!;
          const price = prices.find((p) => p.plan === plan && p.interval === interval);
          const isCurrent = current === plan && currentInterval === interval;
          return (
            <div key={plan} className={`flex flex-col rounded-[18px] border bg-surface p-6 ${current === plan ? "border-brand" : suggested === plan && current === "free" ? "border-brand ring-2 ring-brand/20" : "border-line"}`} data-testid={`plan-${plan}`}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-lg font-bold">{info.name}</p>
                {current === plan ? <span className="badge bg-tint text-brand">Your plan</span> : null}
              </div>
              <p className="text-sm text-muted">{info.who}</p>
              <p className="mt-4 flex items-end gap-1.5">
                <span className="text-4xl font-bold tracking-[-0.03em]">{price?.label ?? "—"}</span>
                <span className="pb-1 text-sm text-muted">{interval === "year" ? "per year" : "per month"}</span>
              </p>
              <ul className="mt-4 flex-1 space-y-2 text-sm">
                {info.points.map((pt) => (
                  <li key={pt} className="flex gap-2">
                    <Check size={16} className="mt-0.5 shrink-0 text-brand" />
                    <span className={pt.endsWith("(coming)") ? "text-muted" : ""}>{pt}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className={`${isCurrent ? "btn-secondary" : "btn-primary"} mt-5 w-full`}
                disabled={isCurrent || !price || busy !== null || (locked && !isCurrent)}
                onClick={() => buy(plan)}
              >
                {busy === plan ? (
                  "Opening…"
                ) : isCurrent ? (
                  "Current plan"
                ) : live ? (
                  `Switch to ${info.name}`
                ) : (
                  <>
                    <Sparkles size={16} /> Upgrade to {info.name}
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
      {checkoutAt ? (
        <p className="mt-4 text-center text-sm text-muted" data-testid="checkout-elsewhere">
          Checkout continues on {new URL(checkoutAt).host}, where payments are set up. You may need to log in there once.
        </p>
      ) : null}
      <p className="mt-4 text-center text-xs text-muted">
        Prices before tax. Checkout by Paddle, our reseller, shows the final price in your currency.
      </p>
    </div>
  );
}
