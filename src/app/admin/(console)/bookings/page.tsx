import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { PageSkeleton } from "@/components/page-header";
import { parseRange, rangeQuery } from "@/lib/admin-range";
import { shortId } from "@/lib/mask";
import { decodeCursor, listBookings } from "@/server/admin/queries";
import { requireStaff } from "@/server/staff";
import { Empty, Mono, NextPage, Pill, RangeChips, localTime, td, th, utc } from "../ui";

export const metadata: Metadata = { title: "Bookings" };

type SP = Record<string, string | string[] | undefined>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const STATUSES = ["confirmed", "pending_approval", "cancelled"];
const SOURCES = ["online", "walk_in", "phone", "imported"];
const ISSUES: Record<string, string> = {
  unsent_confirmation: "Confirmation email not sent",
  overdue_reminder: "Reminder overdue",
  stale_request: "Request waiting over 24 h",
};

async function Bookings({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff("bookings.view", "admin.bookings");
  const sp = await searchParams;
  const now = new Date();
  const issue = ISSUES[str(sp.issue)] ? str(sp.issue) : "";
  const status = STATUSES.includes(str(sp.status)) ? str(sp.status) : "";
  const source = SOURCES.includes(str(sp.source)) ? str(sp.source) : "";
  const workspace = /^[0-9a-f-]{36}$/.test(str(sp.workspace)) ? str(sp.workspace) : "";
  const basis = sp.basis === "start" ? "start" : "created";
  const code = /^\d{1,9}$/.test(str(sp.code)) ? Number(sp.code) : null;
  // Issue views are live snapshots: no date filter.
  const useRange = !issue && sp.range !== "all";
  const range = parseRange(sp, now);
  const { rows, next } = await listBookings({
    issue,
    status,
    source,
    businessId: workspace || null,
    basis,
    code,
    from: useRange ? range.from : undefined,
    to: useRange ? range.to : undefined,
    cursor: decodeCursor(sp.cursor),
  });

  const params = (over: Record<string, string>) => {
    const p = new URLSearchParams();
    const base: Record<string, string> = { issue, status, source, workspace, basis, ...(code != null ? { code: String(code) } : {}) };
    for (const [k, v] of Object.entries({ ...base, ...over })) if (v) p.set(k, v);
    if (useRange && !("range" in over) && !over.issue) for (const [k, v] of new URLSearchParams(rangeQuery(range))) p.set(k, v);
    return `/admin/bookings?${p}`;
  };
  const chip = (label: string, href: string, active: boolean) => (
    <Link key={label} href={href} aria-current={active ? "true" : undefined} className={`rounded-[10px] border px-2.5 py-1 text-[13px] font-bold ${active ? "border-brand bg-tint text-brand" : "border-line bg-surface text-muted hover:text-ink"}`}>
      {label}
    </Link>
  );

  return (
    <>
      <h1 className="mb-1 text-[34px] font-bold tracking-[-0.02em]">Bookings</h1>
      <p className="mb-5 text-muted">
        {issue ? (
          <>Live snapshot: <strong className="text-ink">{ISSUES[issue]}</strong>. <Link className="font-bold text-brand" href="/admin/bookings">Show all bookings</Link></>
        ) : (
          <>Filtered by {basis === "start" ? "start time" : "creation date"} (UTC). Guest details are hidden.</>
        )}
      </p>
      <div className="mb-4 space-y-2.5">
        {!issue ? <RangeChips range={range} base="/admin/bookings" keep={new URLSearchParams(Object.entries({ status, source, workspace, basis }).filter(([, v]) => v)).toString()} /> : null}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[13px] font-bold text-muted">Date basis</span>
          {chip("Created", params({ basis: "created" }), basis === "created")}
          {chip("Starts", params({ basis: "start" }), basis === "start")}
          <span className="ml-3 mr-1 text-[13px] font-bold text-muted">Status</span>
          {chip("Any", params({ status: "" }), !status)}
          {STATUSES.map((s) => chip(s.replace("_", " "), params({ status: s }), status === s))}
          <span className="ml-3 mr-1 text-[13px] font-bold text-muted">Source</span>
          {chip("Any", params({ source: "" }), !source)}
          {SOURCES.map((s) => chip(s.replace("_", " "), params({ source: s }), source === s))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[13px] font-bold text-muted">Needs attention</span>
          {Object.entries(ISSUES).map(([id, label]) => chip(label, `/admin/bookings?issue=${id}`, issue === id))}
          {workspace ? (
            <span className="ml-3 text-[13px]">
              Workspace <Mono>{shortId(workspace)}</Mono> <Link className="font-bold text-brand" href={params({ workspace: "" })}>remove</Link>
            </span>
          ) : null}
          <Link href="/admin/bookings/slot-check" className="ml-auto text-sm font-bold text-brand">Why is a time unavailable? →</Link>
        </div>
      </div>

      <section className="overflow-hidden rounded-[20px] border border-line bg-surface">
        {rows.length === 0 ? (
          <Empty>No bookings match these filters.</Empty>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[980px]">
              <thead className="border-b border-line bg-canvas/60">
                <tr>
                  <th className={th}>Booking</th>
                  <th className={th}>Workspace</th>
                  <th className={th}>Starts · UTC</th>
                  <th className={th}>Starts · local</th>
                  <th className={th}>Status</th>
                  <th className={th}>Source</th>
                  <th className={th}>Emails</th>
                  <th className={th}>Created · UTC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((b) => (
                  <tr key={b.id} className="hover:bg-canvas/60">
                    <td className={td}>
                      <Link href={`/admin/bookings/${b.id}?back=${encodeURIComponent(params({}).slice("/admin/bookings".length))}`} className="font-bold hover:text-brand">#{b.code}</Link>
                      <p className="text-[12px] text-muted">{b.serviceName} · <Mono>{shortId(b.id)}</Mono></p>
                    </td>
                    <td className={td}><Link href={`/admin/customers/${b.businessId}`} className="hover:text-brand">{b.businessName}</Link></td>
                    <td className={td}><Mono>{utc(b.startAt)}</Mono></td>
                    <td className={td}><Mono>{localTime(b.startAt, b.timezone)}</Mono><p className="text-[12px] text-muted">{b.timezone}</p></td>
                    <td className={td}>
                      <Pill tone={b.status === "confirmed" ? "good" : b.status === "cancelled" ? "neutral" : "warn"}>{b.status.replace("_", " ")}</Pill>
                      {b.attendance !== "unknown" ? <p className="mt-1 text-[12px] text-muted">{b.attendance.replace("_", "-")}</p> : null}
                    </td>
                    <td className={td}>{b.source.replace("_", " ")}</td>
                    <td className={`${td} text-[13px]`}>
                      {!b.clientHasEmail ? <span className="text-muted">no email</span> : (
                        <>
                          <p>Conf. {b.confirmationEmailAt ? "✓" : b.source === "online" ? "pending" : "—"}</p>
                          <p>Rem. {b.reminderEmailAt ? "✓" : "—"}</p>
                        </>
                      )}
                    </td>
                    <td className={td}><Mono>{utc(b.createdAt)}</Mono></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <NextPage href={next ? `${params({})}&cursor=${next}` : null} />
      </section>
    </>
  );
}

export default function BookingsPage(props: { searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Bookings searchParams={props.searchParams} />
    </Suspense>
  );
}
