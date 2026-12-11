import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { PageSkeleton } from "@/components/page-header";
import { Tabs } from "@/components/tabs";
import { parseRange } from "@/lib/admin-range";
import { shortId } from "@/lib/mask";
import { roleCan } from "@/lib/staff-roles";
import { decodeCursor, earliestEventAt, listEvents } from "@/server/admin/queries";
import { requireStaff } from "@/server/staff";
import { ActivityTable } from "../activity-table";
import { Mono, NextPage, RangeChips, utcDay } from "../ui";

export const metadata: Metadata = { title: "Activity" };

type SP = Record<string, string | string[] | undefined>;
const str = (v: unknown) => (typeof v === "string" ? v : "");

const VIEWS = [
  { id: "all", label: "All activity", categories: [] as string[], audit: false },
  { id: "customers", label: "Customers", categories: ["customer"], audit: false },
  { id: "bookings", label: "Bookings", categories: ["booking", "messaging"], audit: false },
  { id: "billing", label: "Billing", categories: ["billing"], audit: false },
  { id: "system", label: "System", categories: ["system"], audit: false },
  { id: "staff", label: "Staff audit", categories: ["staff"], audit: true },
  { id: "security", label: "Security", categories: ["security"], audit: true },
] as const;
const RESULTS = ["ok", "failed", "denied", "skipped"];

async function Activity({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await requireStaff("activity.view", "admin.activity");
  const sp = await searchParams;
  const canAudit = roleCan(ctx.staff.role, "audit.view");
  const views = VIEWS.filter((v) => !v.audit || canAudit);
  const view = views.find((v) => v.id === sp.view) ?? views[0];
  // Without audit.view, "All" leaves out staff and security events.
  const categories: string[] = view.categories.length ? [...view.categories] : canAudit ? [] : ["customer", "booking", "messaging", "billing", "system"];
  const q = str(sp.q).trim().slice(0, 80);
  const result = RESULTS.includes(str(sp.result)) ? str(sp.result) : "";
  const workspace = /^[0-9a-f-]{36}$/.test(str(sp.workspace)) ? str(sp.workspace) : "";
  const allTime = sp.range === undefined || sp.range === "all";
  const range = parseRange(sp, new Date());

  const [{ rows, next }, earliest] = await Promise.all([
    listEvents({
      categories,
      q: q || undefined,
      result: result || null,
      businessId: workspace || null,
      from: allTime ? undefined : range.from,
      to: allTime ? undefined : range.to,
      cursor: decodeCursor(sp.cursor),
    }),
    earliestEventAt(),
  ]);

  const qs = (over: Record<string, string>) => {
    const p = new URLSearchParams();
    const base = { view: view.id, q, result, workspace, ...(allTime ? {} : { range: range.preset, ...(range.preset === "custom" ? { from: range.firstDay, to: range.lastDay } : {}) }) };
    for (const [k, v] of Object.entries({ ...base, ...over })) if (v) p.set(k, v);
    return `/admin/activity?${p}`;
  };

  return (
    <>
      <h1 className="mb-1 text-[34px] font-bold tracking-[-0.02em]">Activity</h1>
      <p className="mb-5 text-muted">
        Customer, booking, billing and staff events in one timeline, newest first. Records begin{" "}
        <Mono>{earliest ? utcDay(earliest) : "with the first event"}</Mono>; nothing earlier is reconstructed.
      </p>
      <Tabs label="Activity views" tabs={views.map((v) => ({ href: qs({ view: v.id, cursor: "" }), label: v.label, active: v.id === view.id }))} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form method="get" className="relative w-full max-w-sm" role="search">
          <input type="hidden" name="view" value={view.id} />
          {workspace ? <input type="hidden" name="workspace" value={workspace} /> : null}
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <label htmlFor="aq" className="sr-only">Search action, target or trace ID</label>
          <input id="aq" name="q" defaultValue={q} className="field h-10 pl-9 text-[14px]" placeholder="Action, target ID or trace ID" />
        </form>
        <div className="flex flex-wrap gap-1.5">
          {["", ...RESULTS].map((r) => (
            <Link key={r || "any"} href={qs({ result: r, cursor: "" })} aria-current={result === r ? "true" : undefined} className={`rounded-[10px] border px-2.5 py-1 text-[13px] font-bold ${result === r ? "border-brand bg-tint text-brand" : "border-line bg-surface text-muted hover:text-ink"}`}>
              {r || "All outcomes"}
            </Link>
          ))}
        </div>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link href={qs({ range: "", from: "", to: "", cursor: "" })} aria-current={allTime ? "true" : undefined} className={`rounded-[10px] border px-2.5 py-1 text-[13px] font-bold ${allTime ? "border-brand bg-tint text-brand" : "border-line bg-surface text-muted hover:text-ink"}`}>
          All time
        </Link>
        {!allTime ? <RangeChips range={range} base="/admin/activity" keep={new URLSearchParams(Object.entries({ view: view.id, q, result, workspace }).filter(([, v]) => v)).toString()} /> : (
          <RangeChips range={{ ...range, preset: "custom" }} base="/admin/activity" keep={new URLSearchParams(Object.entries({ view: view.id, q, result, workspace }).filter(([, v]) => v)).toString()} />
        )}
        {workspace ? (
          <span className="text-[13px]">Workspace <Mono>{shortId(workspace)}</Mono> <Link className="font-bold text-brand" href={qs({ workspace: "", cursor: "" })}>remove</Link></span>
        ) : null}
      </div>
      <section className="overflow-hidden rounded-[20px] border border-line bg-surface">
        <ActivityTable rows={rows} />
        <NextPage href={next ? qs({ cursor: next }) : null} />
      </section>
      <p className="mt-3 text-[13px] text-muted">Showing {rows.length} events. Refresh the page for newer events; the list keeps its place by event time and ID.</p>
    </>
  );
}

export default function ActivityPage(props: { searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Activity searchParams={props.searchParams} />
    </Suspense>
  );
}
