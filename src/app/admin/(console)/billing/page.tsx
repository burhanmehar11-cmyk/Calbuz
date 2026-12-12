import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-header";
import { Tabs } from "@/components/tabs";
import { parseRange } from "@/lib/admin-range";
import { formatMoney } from "@/lib/money";
import { hostPayments, planFieldDistribution, subscriptionSummary } from "@/server/admin/queries";
import { billingMissingSetup } from "@/server/billing/paddle";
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
