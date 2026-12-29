import { hasPro } from "@/lib/access";
import { PlanLock } from "@/components/plan-lock";
import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { and, count, eq, gte, lt } from "drizzle-orm";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { db } from "@/db";
import { bookings, clients, services, staff } from "@/db/schema";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { formatMoney } from "@/lib/money";
import { addDaysToKey, dateKeyInZone, dateKeyParts, minutesInZone, weekdayOfKey } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { dayBounds } from "@/server/owner";
import { BarList, ColumnChart, type Column } from "./charts";

export const metadata: Metadata = { title: "Analytics" };

const RANGES = [7, 30, 90] as const;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SOURCE_LABEL = { online: "Booking page", walk_in: "Walk-in", phone: "Phone", imported: "Imported", poll: "Meeting poll" } as const;

function Delta({ now, before, goodWhenUp = true }: { now: number; before: number; goodWhenUp?: boolean }) {
  if (before === 0 && now === 0) return <span className="text-xs text-muted">No change</span>;
  if (before === 0) return <span className="text-xs text-muted">New this period</span>;
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0)
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted">
        <Minus size={13} /> Same as before
      </span>
    );
  const up = pct > 0;
  const good = up === goodWhenUp;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-bold ${good ? "text-success" : "text-alert"}`}>
      <Icon size={14} />
      {up ? "+" : ""}
      {pct}% <span className="ml-1 font-medium text-muted">vs previous period</span>
    </span>
  );
}

function Tile({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-[16px] border border-line bg-surface p-5">
      <p className="text-sm font-semibold text-muted">{label}</p>
      <p className="mt-1.5 text-[30px] font-bold leading-none tracking-[-0.02em] text-ink tabular-nums">{value}</p>
      <div className="mt-2 min-h-4">{children}</div>
    </div>
  );
}

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[16px] border border-line bg-surface p-5 sm:p-6">
      <h2 className="font-bold text-ink">{title}</h2>
      {subtitle ? <p className="text-sm text-muted">{subtitle}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

async function Analytics({ searchParams }: { searchParams: PageProps<"/app/analytics">["searchParams"] }) {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return <PlanLock feature="Analytics" />;
  const tz = business.timezone;
  const sp = await searchParams;
  const range = RANGES.find((r) => String(r) === sp.range) ?? 30;
  const now = new Date();
  const todayKey = dateKeyInZone(now, tz);
  const firstKey = addDaysToKey(todayKey, -(range - 1));
  const prevKey = addDaysToKey(firstKey, -range);
  const start = dayBounds(business, firstKey).start;
  const prevStart = dayBounds(business, prevKey).start;
  const end = dayBounds(business, todayKey).end;

  const [rows, [newClients], [prevClients]] = await Promise.all([
    db
      .select({
        startAt: bookings.startAt,
        status: bookings.status,
        attendance: bookings.attendance,
        paid: bookings.amountPaidMinor,
        gift: bookings.giftMinor,
        source: bookings.source,
        service: services.name,
        staffId: staff.id, staffName: staff.name,
      })
      .from(bookings)
      .innerJoin(services, eq(services.id, bookings.serviceId))
      .leftJoin(staff, eq(staff.id, bookings.staffId))
      .where(and(eq(bookings.businessId, business.id), gte(bookings.startAt, prevStart), lt(bookings.startAt, end))),
    db
      .select({ n: count() })
      .from(clients)
      .where(and(eq(clients.businessId, business.id), gte(clients.createdAt, start), lt(clients.createdAt, end))),
    db
      .select({ n: count() })
      .from(clients)
      .where(and(eq(clients.businessId, business.id), gte(clients.createdAt, prevStart), lt(clients.createdAt, start))),
  ]);

  const cur = rows.filter((r) => r.startAt >= start);
  const prev = rows.filter((r) => r.startAt < start);
  const live = (list: typeof rows) => list.filter((r) => r.status !== "cancelled");
  const scheduled = live(cur);
  const past = scheduled.filter((r) => r.startAt < now);
  const noShows = past.filter((r) => r.attendance === "no_show").length;
  const collected = scheduled.reduce((s, r) => s + r.paid, 0);
  const byGift = scheduled.reduce((s, r) => s + r.gift, 0);
  const prevCollected = live(prev).reduce((s, r) => s + r.paid, 0);
  const cancelled = cur.filter((r) => r.status === "cancelled").length;
  const prevCancelled = prev.filter((r) => r.status === "cancelled").length;

  // Bookings over time: per day, or per week for 90 days.
  const keys = Array.from({ length: range }, (_, i) => addDaysToKey(firstKey, i));
  const perDay = new Map(keys.map((k) => [k, 0]));
  for (const r of scheduled) {
    const k = dateKeyInZone(r.startAt, tz);
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  }
  let series: Column[];
  if (range === 90) {
    series = [];
    for (let i = 0; i < keys.length; i += 7) {
      const week = keys.slice(i, i + 7);
      const p = dateKeyParts(week[0]);
      const e = dateKeyParts(week[week.length - 1]);
      series.push({
        key: week[0],
        label: i % 14 === 0 ? `${p.day} ${p.month}` : "",
        title: `Week of ${p.day} ${p.month} – ${e.day} ${e.month}`,
        value: week.reduce((s, k) => s + (perDay.get(k) ?? 0), 0),
      });
    }
  } else {
    series = keys.map((k, i) => {
      const p = dateKeyParts(k);
      return {
        key: k,
        label: range === 7 ? p.weekday : i % 5 === 0 || i === keys.length - 1 ? `${p.day}` : "",
        title: `${p.weekday}, ${p.day} ${p.month}`,
        value: perDay.get(k) ?? 0,
      };
    });
  }

  const byWeekday = WEEKDAYS.map((label, i) => ({
    key: label,
    label,
    title: label,
    value: scheduled.filter((r) => (weekdayOfKey(dateKeyInZone(r.startAt, tz)) + 6) % 7 === i).length,
  }));

  const hourCounts = new Map<number, number>();
  for (const r of scheduled) {
    const h = Math.floor(minutesInZone(r.startAt, tz) / 60);
    hourCounts.set(h, (hourCounts.get(h) ?? 0) + 1);
  }
  const busiestHour = [...hourCounts.entries()].sort((a, b) => b[1] - a[1])[0];

  const services_ = new Map<string, { n: number; paid: number }>();
  for (const r of scheduled) {
    const s = services_.get(r.service) ?? { n: 0, paid: 0 };
    services_.set(r.service, { n: s.n + 1, paid: s.paid + r.paid });
  }
  const serviceRows = [...services_.entries()]
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, 6)
    .map(([label, v]) => ({
      label,
      value: v.n,
      note: v.paid > 0 ? `${formatMoney(v.paid, business.currency)} collected` : undefined,
    }));

  const sources = (Object.keys(SOURCE_LABEL) as (keyof typeof SOURCE_LABEL)[])
    .map((k) => ({ label: SOURCE_LABEL[k], value: scheduled.filter((r) => r.source === k).length }))
    .filter((s) => s.value > 0)
    .sort((a, b) => b.value - a.value);

  const hourName = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "AM" : "PM"}`;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-full border border-line bg-surface p-1 text-sm font-bold" role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <Link
              key={r}
              href={r === 30 ? "/app/analytics" : `/app/analytics?range=${r}`}
              aria-current={r === range ? "page" : undefined}
              className={`rounded-full px-4 py-1.5 ${r === range ? "bg-ink text-canvas" : "text-muted hover:text-ink"}`}
            >
              Last {r} days
            </Link>
          ))}
        </div>
        <p className="text-sm text-muted">
          {dateKeyParts(firstKey).day} {dateKeyParts(firstKey).month} – {dateKeyParts(todayKey).day}{" "}
          {dateKeyParts(todayKey).month} · by appointment date
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Bookings" value={scheduled.length.toLocaleString("en-US")}>
          <Delta now={scheduled.length} before={live(prev).length} />
        </Tile>
        <Tile label="Collected" value={formatMoney(collected, business.currency)}>
          <Delta now={collected} before={prevCollected} />
          {byGift ? <span className="mt-1 block text-xs text-muted" data-testid="collected-gift">{formatMoney(byGift, business.currency)} of it by gift card</span> : null}
        </Tile>
        <Tile label="New clients" value={(newClients?.n ?? 0).toLocaleString("en-US")}>
          <Delta now={newClients?.n ?? 0} before={prevClients?.n ?? 0} />
        </Tile>
        <Tile label="No-show rate" value={past.length ? `${Math.round((noShows / past.length) * 100)}%` : "–"}>
          <span className="text-xs text-muted">
            {noShows} of {past.length} past visit{past.length === 1 ? "" : "s"} · {cancelled} cancelled
            {prevCancelled ? ` (${prevCancelled} before)` : ""}
          </span>
        </Tile>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Panel
            title="Bookings over time"
            subtitle={range === 90 ? "Per week, cancelled bookings left out" : "Per day, cancelled bookings left out"}
          >
            <ColumnChart data={series} unit={["booking", "bookings"]} />
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer font-semibold text-brand">Show as table</summary>
              <table className="mt-3 w-full text-left">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="py-1 font-semibold">{range === 90 ? "Week" : "Day"}</th>
                    <th className="py-1 text-right font-semibold">Bookings</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {series.map((s) => (
                    <tr key={s.key}>
                      <td className="py-1.5">{s.title}</td>
                      <td className="py-1.5 text-right tabular-nums">{s.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </Panel>
        </div>
        <Panel title="Popular services" subtitle="Bookings per service">
          {serviceRows.length ? (
            <BarList rows={serviceRows} unit={["booking", "bookings"]} />
          ) : (
            <p className="text-sm text-muted">No bookings in this period yet.</p>
          )}
        </Panel>
      </div>

      {business.plan === "business" && <div className="mt-5 overflow-x-auto">
        <Panel title="Staff performance" subtitle="Visits in this period, excluding cancellations">
          <table className="w-full text-right text-sm">
            <thead><tr><th className="text-left">Staff</th><th>Visits</th><th>No-shows</th><th>Collected</th></tr></thead>
            <caption className="caption-bottom pt-3 text-left"><Link href="/app/commission" className="font-semibold text-brand">See what each person earns</Link></caption>
            <tbody>{Array.from(new Set(scheduled.map((s) => s.staffId))).map((id) => {
              const visits = scheduled.filter((s) => s.staffId === id);
              return <tr key={id ?? "owner"} className="border-t border-line"><td className="py-3 text-left">{visits[0].staffName ?? "Unassigned"}</td>
                <td>{visits.length}</td><td>{visits.filter((s) => s.attendance === "no_show").length}</td>
                <td>{formatMoney(visits.reduce((sum,s) => sum + s.paid, 0),business.currency)}</td></tr>;
            })}</tbody>
          </table>
          {!scheduled.length && <p className="mt-3 text-muted">No bookings in this period.</p>}
        </Panel>
      </div>}
      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Panel
            title="Busiest days"
            subtitle={
              busiestHour
                ? `Most popular start time: ${hourName(busiestHour[0])} (${busiestHour[1]} booking${busiestHour[1] === 1 ? "" : "s"})`
                : "Bookings by day of the week"
            }
          >
            <ColumnChart data={byWeekday} unit={["booking", "bookings"]} height={180} labelCap />
          </Panel>
        </div>
        <Panel title="Where bookings come from">
          {sources.length ? (
            <BarList rows={sources} unit={["booking", "bookings"]} />
          ) : (
            <p className="text-sm text-muted">No bookings in this period yet.</p>
          )}
        </Panel>
      </div>
    </>
  );
}

export default function AnalyticsPage(props: PageProps<"/app/analytics">) {
  return (
    <>
      <PageHeader title="Analytics" subtitle="How your bookings are going." />
      <Suspense fallback={<PageSkeleton />}>
        <Analytics searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
