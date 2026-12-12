import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-header";
import { Tabs } from "@/components/tabs";
import { parseRange } from "@/lib/admin-range";
import { formatMoney } from "@/lib/money";
import { hostPayments, planFieldDistribution, subscriptionSummary } from "@/server/admin/queries";
import { billingMissingSetup, checkPaddle } from "@/server/billing/paddle";
import { requireStaff } from "@/server/staff";
import { Empty, KV, Mono, NotConnected, Panel, RangeChips, td, th } from "../ui";

export const metadata: Metadata = { title: "Billing" };

type SP = Record<string, string | string[] | undefined>;

async function Billing({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff("billing.view", "admin.billing");
  const sp = await searchParams;
  const tab = sp.tab === "host" ? "host" : sp.tab === "fees" ? "fees" : "subscriptions";
  const range = parseRange(sp, new Date());
  const [host, plans, subs] = await Promise.all([
    tab === "host" ? hostPayments(range) : Promise.resolve([]),
    planFieldDistribution(),
    subscriptionSummary(),
  ]);
  const missing = billingMissingSetup();
  const check = tab === "subscriptions" ? await checkPaddle() : null;

  return (
    <>
      <h1 className="mb-1 text-[34px] font-bold tracking-[-0.02em]">Billing</h1>
      <p className="mb-5 text-muted">Money paid to CalBuz, money hosts collect from their clients, and platform fees are kept apart.</p>
      <Tabs
        label="Billing views"
        tabs={[
          { href: "/admin/billing", label: "CalBuz subscriptions", active: tab === "subscriptions" },
          { href: "/admin/billing?tab=host", label: "Host payments", active: tab === "host" },
          { href: "/admin/billing?tab=fees", label: "Platform fees", active: tab === "fees" },
        ]}
      />
      {tab === "subscriptions" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {check ? (
            <Panel title="Paddle connection">
              <div data-testid="paddle-check">
                {check.error ? (
                  <p className="mb-3 rounded-[10px] border border-alert/40 bg-alert/5 p-3 text-sm font-semibold text-alert">{check.error}</p>
                ) : (
                  <p className="mb-3 rounded-[10px] border border-success/40 bg-success/10 p-3 text-sm font-semibold">
                    Connected. Paddle has {check.pricesSeen} active price{check.pricesSeen === 1 ? "" : "s"}; {check.matched.length} of 4 plan prices found.
                  </p>
                )}
                {check.mismatch ? <p className="mb-3 text-sm font-semibold text-alert">{check.mismatch}</p> : null}
                <KV
                  rows={[
                    ["Environment", <Mono key="e">{`${check.environment} (from ${check.environmentFrom})`}</Mono>],
                    ["PADDLE_API_KEY", <Mono key="a">{check.apiKey}</Mono>],
                    ["PADDLE_CLIENT_TOKEN", <Mono key="t">{check.clientToken}</Mono>],
                    ["PADDLE_WEBHOOK_SECRET", <Mono key="w">{check.webhookSecret}</Mono>],
                    ...(["pro", "team"] as const).flatMap((plan) =>
                      (["month", "year"] as const).map((interval) => {
                        const m = check.matched.find((p) => p.plan === plan && p.interval === interval);
                        return [
                          `${plan === "pro" ? "Pro" : "Team"} ${interval === "month" ? "monthly" : "yearly"}`,
                          <Mono key={`${plan}${interval}`}>{m ? `${m.priceId} · ${formatMoney(m.amountMinor, m.currency)}` : "not found"}</Mono>,
                        ] as [string, React.ReactNode];
                      }),
                    ),
                  ]}
                />
                <p className="mt-3 text-[13px] text-muted">
                  401: the API key is wrong or from the other environment. 403: give the key permission to read prices and products
                  (and write customers, transactions, subscriptions and portal sessions). &ldquo;not found&rdquo;: name the products
                  with &ldquo;Pro&rdquo; and &ldquo;Team&rdquo; and give each a monthly and a yearly price, or set PADDLE_PRICE_* ids.
                </p>
              </div>
            </Panel>
          ) : null}
          <Panel title="Paddle subscriptions">
            {missing.length ? (
              <NotConnected what="Paddle" why={`Set ${missing.join(", ")} where CalBuz is hosted (see docs/billing.md).`} />
            ) : subs.length === 0 ? (
              <Empty>No subscriptions yet.</Empty>
            ) : (
              <KV rows={subs.map((r) => [`${r.plan} · ${r.status ?? "?"} · ${r.interval ?? "?"}`, <Mono key={`${r.plan}${r.status}${r.interval}`}>{r.n}</Mono>])} />
            )}
            <p className="mt-3 text-[13px] text-muted">
              Paddle is the Merchant of Record: invoices, tax, refunds and revenue reports are in the Paddle dashboard.
            </p>
          </Panel>
          <Panel title="Plan value on workspaces">
            <KV rows={plans.map((p) => [p.plan, <Mono key={p.plan}>{p.n}</Mono>])} />
            <p className="mt-3 text-[13px] text-muted">The plan field stored on each workspace. Paid plans follow the Paddle subscription; a paid plan without one was set by hand.</p>
          </Panel>
        </div>
      ) : null}
      {tab === "host" ? (
        <>
          <div className="mb-4"><RangeChips range={range} base="/admin/billing" keep="tab=host" /></div>
          <Panel title="Recorded by hosts, by currency" pad={false}>
            {host.length === 0 ? <Empty>No host payments recorded for bookings created in this period.</Empty> : (
              <table className="w-full">
                <thead className="border-y border-line bg-canvas/60">
                  <tr><th className={th}>Currency</th><th className={th}>Bookings with a payment</th><th className={th}>Workspaces</th><th className={th}>Recorded paid</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {host.map((h) => (
                    <tr key={h.currency}>
                      <td className={`${td} font-bold`}>{h.currency}</td>
                      <td className={td}><Mono>{h.bookings}</Mono></td>
                      <td className={td}><Mono>{h.workspaces}</Mono></td>
                      <td className={td}><Mono>{formatMoney(h.paidMinor, h.currency)}</Mono></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="px-5 py-3 text-[13px] text-muted">
              Guests paying hosts, marked by hand; by booking creation date (UTC). Currencies are never added together. This is the hosts&rsquo; revenue, not CalBuz&rsquo;s.
            </p>
          </Panel>
        </>
      ) : null}
      {tab === "fees" ? (
        <Panel title="Platform fees">
          <p className="text-muted">CalBuz takes no fee on bookings or host payments today, so there is nothing to show.</p>
        </Panel>
      ) : null}
    </>
  );
}

export default function BillingPage(props: { searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Billing searchParams={props.searchParams} />
    </Suspense>
  );
}
