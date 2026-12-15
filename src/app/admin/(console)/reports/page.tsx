import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-header";
import { ColumnChart } from "@/app/app/analytics/charts";
import { parseRange, rangeQuery } from "@/lib/admin-range";
import { reportData } from "@/server/admin/reports";
import { requireStaff } from "@/server/staff";
import { Empty, Panel, Stat, RangeChips, th, td } from "../ui";
export const metadata = { title: "Reports" };

async function Reports({ searchParams }: PageProps<"/admin/reports">) {
  await requireStaff("overview.view", "admin.reports");
  const range = parseRange(await searchParams, new Date());
  const { days, sources, totals } = await reportData(range);
  const download = (table: string) => (
    <a className="btn-secondary btn-sm" download href={`/admin/reports/export?${rangeQuery(range)}&table=${table}`}>
      Download CSV
    </a>
  );
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[34px] font-bold tracking-tight">Reports</h1>
        <p className="text-muted">
          Signups, trials and bookings across all accounts, including staff. All dates are UTC.
        </p>
      </div>
      <RangeChips range={range} base="/admin/reports" />
      <form className="flex flex-wrap items-end gap-3" action="/admin/reports">
        <input name="range" type="hidden" value="custom" />
        <label className="label">
          From
          <input
            type="date"
            className="field"
            name="from"
            required
            defaultValue={range.firstDay}
            key={range.firstDay}
          />
        </label>
        <label className="label">
          Through
          <input type="date" className="field" name="to" required defaultValue={range.lastDay} key={range.lastDay} />
        </label>
        <button className="btn-secondary">Apply dates</button>
      </form>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Signups" value={totals.signups} sub="New accounts" />
        <Stat label="Pro trials" value={totals.trials} sub="New starts recorded since launch" />
        <Stat label="Bookings" value={totals.bookings} sub="Created in this period" />
        <Stat label="Cancelled" value={totals.cancelled} sub="Of those bookings" />
      </div>
      <Panel title="Signup sources" action={download("sources")} pad={false}>
        <p className="px-5 pb-4 text-sm text-muted">
          Accounts created in this period, grouped by campaign or referring site. The last two columns show how many
          have since set up a workspace or received a non-cancelled, approved online booking.
        </p>
        {sources.length ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {["Source", "Signups", "Workspace owners", "With bookings"].map((h) => (
                    <th key={h} className={th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sources.map((s) => (
                  <tr key={s.source}>
                    <td className={td}>{s.source}</td>
                    <td className={td}>
                      <div className="flex items-center gap-2">
                        <span className="w-9 font-mono">{s.accounts}</span>
                        <span className="h-2 w-24 rounded-full bg-line">
                          <span
                            className="block h-2 rounded-full bg-brand"
                            style={{ width: `${(100 * s.accounts) / sources[0].accounts}%` }}
                          />
                        </span>
                      </div>
                    </td>
                    <td className={td}>{s.setup}</td>
                    <td className={td}>{s.booked}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No new accounts in this period.</Empty>
        )}
      </Panel>
      <Panel title="Daily activity" action={download("daily")}>
        <p className="mb-4 text-sm text-muted">
          Bookings by creation date. Includes later cancellations and excludes requests still awaiting approval.
        </p>
        <ColumnChart
          unit={["booking", "bookings"]}
          labelCap={range.days <= 14}
          data={days.map((d) => ({
            key: d.day,
            title: d.day,
            label: range.days <= 14 || d.day.endsWith("-01") ? d.day.slice(5) : "",
            value: d.bookings,
          }))}
        />
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-bold text-brand">View daily totals</summary>
          <div className="max-h-96 overflow-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {["Date", "Signups", "Trials", "Bookings", "Cancelled"].map((h) => (
                    <th key={h} className={th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day}>
                    {[d.day, d.signups, d.trials, d.bookings, d.cancelled].map((v, i) => (
                      <td key={i} className={td}>
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Panel>
    </div>
  );
}
export default function Page(props: PageProps<"/admin/reports">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Reports {...props} />
    </Suspense>
  );
}
