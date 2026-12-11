import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { CalendarDays, ChevronRight, CreditCard, TrendingUp, Users } from "lucide-react";
import { ColumnChart } from "@/app/app/analytics/charts";
import { PageSkeleton } from "@/components/page-header";
import { changeLabel, parseRange, rangeDays, rangeQuery } from "@/lib/admin-range";
import { roleCan } from "@/lib/staff-roles";
import { attentionQueue, growthFunnel, listEvents, overviewNumbers } from "@/server/admin/queries";
import { requireStaff } from "@/server/staff";
import { ActivityTable } from "./activity-table";
import { Freshness, NotConnected, Panel, Pill, RangeChips, Stat } from "./ui";

export const metadata: Metadata = { title: "Overview" };

async function Overview({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireStaff("overview.view", "admin.overview");
  const sp = await searchParams;
  const now = new Date();
  const range = parseRange(sp, now);
  const includeStaff = sp.staff === "1";
  const canRecords = roleCan(ctx.staff.role, "customers.view");
  const canActivity = roleCan(ctx.staff.role, "activity.view");

  const [nums, funnel, queue, latest] = await Promise.all([
    overviewNumbers(range, includeStaff),
    growthFunnel(range, includeStaff),
    canRecords ? attentionQueue(now) : Promise.resolve([]),
    canActivity ? listEvents({ limit: 8 }) : Promise.resolve({ rows: [], next: null }),
  ]);
  const chart = rangeDays(range).map((day) => ({
    key: day,
    label: range.days <= 14 || day.endsWith("-01") || day.endsWith("-15") ? day.slice(5).replace("-", "/") : "",
    title: day,
    value: nums.perDay.get(day) ?? 0,
  }));
  const wsChange = changeLabel(nums.newWorkspaces, nums.newWorkspacesPrev, "count");
  const bkChange = changeLabel(nums.bookingsCreated, nums.bookingsCreatedPrev, "percent");
  const open = queue.filter((q) => q.count > 0);

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[34px] font-bold tracking-[-0.02em]">Overview</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-muted">
            {includeStaff ? "All workspaces" : `Customer workspaces${nums.excludedWorkspaces ? ` (${nums.excludedWorkspaces} staff-owned excluded)` : ""}`}
            <span aria-hidden>·</span>
            <Freshness now={now} />
          </p>
        </div>
        <Link href={`/admin?${rangeQuery(range)}${includeStaff ? "" : "&staff=1"}`} className="btn-secondary btn-sm">
          {includeStaff ? "Exclude staff workspaces" : "Include staff workspaces"}
        </Link>
      </div>
      <div className="mb-5">
        <RangeChips range={range} base="/admin" keep={includeStaff ? "staff=1" : ""} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Active MRR"
          icon={TrendingUp}
          value="—"
          sub="Not connected: no billing provider yet"
          href={roleCan(ctx.staff.role, "billing.view") ? "/admin/billing" : undefined}
        />
        <Stat
          label="Paid subscriptions"
          icon={CreditCard}
          value="—"
          sub={`Not connected · ${nums.workspacesOnPaidPlanField} on a paid plan value`}
          href={roleCan(ctx.staff.role, "billing.view") ? "/admin/billing" : undefined}
        />
        <Stat
          label="New workspaces"
          icon={Users}
          value={nums.newWorkspaces}
          sub={<>{wsChange} vs. the previous {range.days === 1 ? "day" : `${range.days} days`}</>}
          href={canRecords ? "/admin/customers" : undefined}
        />
        <Stat
          label="Bookings created"
          icon={CalendarDays}
          value={nums.bookingsCreated}
          sub={
            <>
              {bkChange ? `${bkChange} vs. previous period` : "No bookings in the previous period"} · {nums.bookingsCancelled} since cancelled
            </>
          }
          href={roleCan(ctx.staff.role, "bookings.view") ? `/admin/bookings?basis=created&${rangeQuery(range)}` : undefined}
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.45fr_1fr]">
        <Panel
          title="Bookings created"
          action={
            roleCan(ctx.staff.role, "bookings.view") ? (
              <Link href={`/admin/bookings?basis=created&${rangeQuery(range)}`} className="inline-flex items-center gap-1 text-sm font-bold text-brand">
                View bookings <ChevronRight size={15} aria-hidden />
              </Link>
            ) : null
          }
        >
          <p className="mb-3 text-[13px] text-muted">
            By creation date, UTC. Excludes requests still awaiting approval; includes bookings cancelled later.
          </p>
          <ColumnChart data={chart} unit={["booking", "bookings"]} labelCap={range.days <= 14} />
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-bold text-muted">Show as a table</summary>
            <table className="mt-2 w-full max-w-sm font-mono text-[13px]">
              <tbody>
                {chart.map((c) => (
                  <tr key={c.key} className="border-b border-line">
                    <td className="py-1">{c.key}</td>
                    <td className="py-1 text-right tabular-nums">{c.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </Panel>

        {canRecords ? (
          <Panel title="Needs attention" action={<Pill tone={open.length ? "warn" : "good"}>{open.length ? `${open.length} open` : "All clear"}</Pill>} pad={false}>
            <ul className="divide-y divide-line">
              {queue.map((item) => (
                <li key={item.id}>
                  <Link href={item.href} className="flex items-center gap-3 px-5 py-3 hover:bg-canvas/60">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">{item.label}</p>
                      <p className="text-[13px] text-muted">{item.next}</p>
                    </div>
                    <span className={`font-mono text-lg tabular-nums ${item.count ? "text-ink" : "text-muted"}`}>{item.count}</span>
                    <ChevronRight size={16} className="text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
              <li className="px-5 py-3 text-[13px] text-muted">
                Snapshot now, not filtered by date. Paid-but-locked accounts and calendar failures appear here once billing and
                calendar sync are connected.
              </li>
            </ul>
          </Panel>
        ) : null}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_1.45fr]">
        <Panel title="Growth">
          <p className="mb-3 text-[13px] text-muted">Workspaces created in {range.label} (UTC) and how far they got.</p>
          <ol className="space-y-2.5">
            {[
              ["Accounts created", funnel.signups],
              ["Workspaces created", funnel.workspaces],
              ["Set opening hours", funnel.withHours],
              ["Have a live service", funnel.withService],
              ["Received an online booking", funnel.withOnlineBooking],
            ].map(([label, n], i) => {
              const base = funnel.workspaces || 1;
              const pct = i >= 2 ? Math.round(((n as number) / base) * 100) : null;
              return (
                <li key={label as string} className="flex items-center gap-3">
                  <span className="w-48 shrink-0 text-[14px]">{label}</span>
                  {pct !== null ? (
                    <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-line/70" aria-hidden>
                      <span className="absolute inset-y-0 left-0 rounded-full bg-chart" style={{ width: `${pct}%` }} />
                    </span>
                  ) : (
                    <span className="flex-1" aria-hidden />
                  )}
                  <span className="w-20 text-right font-mono text-[13px] tabular-nums">
                    {n as number}
                    {pct !== null ? <span className="text-muted"> · {pct}%</span> : null}
                  </span>
                </li>
              );
            })}
          </ol>
          {canRecords ? (
            <div className="mt-4 flex flex-wrap gap-2 text-sm">
              <Link href="/admin/customers?filter=no_service" className="font-bold text-brand">No live service →</Link>
              <Link href="/admin/customers?filter=no_booking" className="font-bold text-brand">No online booking yet →</Link>
            </div>
          ) : null}
        </Panel>

        {canActivity ? (
          <Panel
            title="Latest activity"
            pad={false}
            action={
              <Link href="/admin/activity" className="inline-flex items-center gap-1 text-sm font-bold text-brand">
                All activity <ChevronRight size={15} aria-hidden />
              </Link>
            }
          >
            <ActivityTable rows={latest.rows} />
          </Panel>
        ) : (
          <Panel title="Revenue">
            <NotConnected what="Billing provider" why="Revenue numbers appear once a billing provider is chosen and connected." />
          </Panel>
        )}
      </div>
    </>
  );
}

export default function OverviewPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Overview searchParams={props.searchParams} />
    </Suspense>
  );
}
