import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { and, eq, gte, isNull, lt } from "drizzle-orm";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { db } from "@/db";
import { dateOverrides, holidays, weeklyHours } from "@/db/schema";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import {
  addDaysToKey,
  dateKeyInZone,
  dateKeyParts,
  isDateKey,
  minutesInZone,
  weekdayOfKey,
} from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { agendaBetween, dayBounds, type AgendaItem } from "@/server/owner";

export const metadata: Metadata = { title: "Calendar" };

const HOUR_PX = 64;
const PX = HOUR_PX / 60;

type Span = { start: number; end: number };

/** Places overlapping bookings side by side: returns lane index and lane count per booking. */
function layout(items: { id: string; start: number; end: number }[]) {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const out = new Map<string, { lane: number; lanes: number }>();
  let cluster: typeof sorted = [];
  let clusterEnd = -1;
  let laneEnds: number[] = [];
  const flush = () => {
    for (const it of cluster) out.set(it.id, { lane: out.get(it.id)!.lane, lanes: laneEnds.length });
    cluster = [];
    laneEnds = [];
  };
  for (const it of sorted) {
    if (it.start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= it.start);
    if (lane === -1) lane = laneEnds.push(it.end) - 1;
    else laneEnds[lane] = it.end;
    out.set(it.id, { lane, lanes: 0 });
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.end);
  }
  flush();
  return out;
}

function hourLabel(h: number) {
  const hh = h % 24;
  return `${hh % 12 === 0 ? 12 : hh % 12} ${hh < 12 ? "AM" : "PM"}`;
}

async function Week({ searchParams }: { searchParams: PageProps<"/app/calendar">["searchParams"] }) {
  const { business } = await requireBusiness();
  const tz = business.timezone;
  const sp = await searchParams;
  const now = new Date();
  const todayKey = dateKeyInZone(now, tz);
  const anchor = typeof sp.date === "string" && isDateKey(sp.date) ? sp.date : todayKey;
  // Weeks start on Monday.
  const weekStart = addDaysToKey(anchor, -((weekdayOfKey(anchor) + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => addDaysToKey(weekStart, i));
  const weekEnd = addDaysToKey(weekStart, 7);

  const [agenda, hours, overrides, offDays] = await Promise.all([
    agendaBetween(business.id, dayBounds(business, weekStart).start, dayBounds(business, weekEnd).start),
    db
      .select()
      .from(weeklyHours)
      .where(and(eq(weeklyHours.businessId, business.id), isNull(weeklyHours.staffId))),
    db
      .select()
      .from(dateOverrides)
      .where(
        and(
          eq(dateOverrides.businessId, business.id),
          isNull(dateOverrides.staffId),
          gte(dateOverrides.date, weekStart),
          lt(dateOverrides.date, weekEnd),
        ),
      ),
    db
      .select({ date: holidays.date, name: holidays.name })
      .from(holidays)
      .where(
        and(
          eq(holidays.businessId, business.id),
          eq(holidays.closed, true),
          gte(holidays.date, weekStart),
          lt(holidays.date, weekEnd),
        ),
      ),
  ]);

  // Open hours and labels per day.
  const dayInfo = days.map((key) => {
    const holiday = offDays.find((h) => h.date === key);
    const override = overrides.find((o) => o.date === key);
    let open: Span[] = hours
      .filter((h) => h.weekday === weekdayOfKey(key))
      .map((h) => ({ start: h.startMinute, end: h.endMinute }));
    if (override) {
      open =
        override.closed || override.startMinute === null || override.endMinute === null
          ? []
          : [{ start: override.startMinute, end: override.endMinute }];
    }
    if (holiday) open = [];
    const items = agenda
      .filter((a) => dateKeyInZone(a.booking.startAt, tz) === key)
      .map((a) => {
        const start = minutesInZone(a.booking.startAt, tz);
        const len = Math.max(15, Math.round((a.booking.endAt.getTime() - a.booking.startAt.getTime()) / 60_000));
        return { a, start, end: Math.min(24 * 60, start + len) };
      });
    return { key, open, holiday: holiday?.name ?? (override?.closed ? override.note || "Closed" : null), items };
  });

  // Visible hours: everything open or booked this week, at least 8 AM to 6 PM.
  const mins = dayInfo.flatMap((d) => [...d.open.map((o) => o.start), ...d.items.map((i) => i.start)]);
  const maxs = dayInfo.flatMap((d) => [...d.open.map((o) => o.end), ...d.items.map((i) => i.end)]);
  const firstHour = Math.max(0, Math.min(8, ...mins.map((m) => Math.floor(m / 60))));
  const lastHour = Math.min(24, Math.max(18, ...maxs.map((m) => Math.ceil(m / 60))));
  const hoursShown = Array.from({ length: lastHour - firstHour }, (_, i) => firstHour + i);
  const top = (m: number) => (m - firstHour * 60) * PX;
  const nowMin = minutesInZone(now, tz);

  const first = dateKeyParts(days[0]);
  const last = dateKeyParts(days[6]);
  const rangeLabel =
    first.month === last.month
      ? `${first.day} – ${last.day} ${last.month} ${days[6].slice(0, 4)}`
      : `${first.day} ${first.month} – ${last.day} ${last.month} ${days[6].slice(0, 4)}`;
  const total = agenda.length;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link href="/app/calendar" className="btn-secondary btn-sm">
          Today
        </Link>
        <div className="flex">
          <Link
            href={`/app/calendar?date=${addDaysToKey(weekStart, -7)}`}
            className="inline-flex size-9 items-center justify-center rounded-full hover:bg-surface"
            aria-label="Previous week"
          >
            <ChevronLeft size={18} />
          </Link>
          <Link
            href={`/app/calendar?date=${addDaysToKey(weekStart, 7)}`}
            className="inline-flex size-9 items-center justify-center rounded-full hover:bg-surface"
            aria-label="Next week"
          >
            <ChevronRight size={18} />
          </Link>
        </div>
        <h2 className="text-xl font-bold text-ink">{rangeLabel}</h2>
        <span className="text-sm text-muted">
          {total} booking{total === 1 ? "" : "s"}
        </span>
        <div className="ml-auto inline-flex rounded-full border border-line bg-surface p-1 text-sm font-bold">
          <Link href={`/app?date=${anchor}`} className="rounded-full px-3.5 py-1.5 text-muted hover:text-ink">
            Day
          </Link>
          <span className="rounded-full bg-ink px-3.5 py-1.5 text-canvas">Week</span>
          <Link href="/app/bookings" className="rounded-full px-3.5 py-1.5 text-muted hover:text-ink">
            List
          </Link>
        </div>
      </div>

      <div className="overflow-x-auto rounded-[16px] border border-line bg-surface">
        <div className="min-w-[760px]">
          {/* day headers */}
          <div className="sticky top-0 z-10 grid grid-cols-[56px_repeat(7,1fr)] border-b border-line bg-surface">
            <div />
            {dayInfo.map((d) => {
              const p = dateKeyParts(d.key);
              const isToday = d.key === todayKey;
              return (
                <Link
                  key={d.key}
                  href={`/app?date=${d.key}`}
                  className="border-l border-line px-2 py-2.5 text-center hover:bg-canvas"
                >
                  <span className={`block text-xs font-bold uppercase ${isToday ? "text-brand" : "text-muted"}`}>
                    {p.weekday}
                  </span>
                  <span
                    className={`mx-auto mt-0.5 inline-flex size-8 items-center justify-center rounded-full text-lg font-bold ${
                      isToday ? "bg-brand text-on-brand" : "text-ink"
                    }`}
                  >
                    {p.day}
                  </span>
                  <span className="block truncate text-[11px] font-semibold text-muted">
                    {d.holiday ? (
                      <span className="rounded bg-accent/25 px-1.5 text-ink">{d.holiday}</span>
                    ) : d.open.length === 0 ? (
                      "Closed"
                    ) : d.items.length > 0 ? (
                      `${d.items.length} booked`
                    ) : (
                      "Open"
                    )}
                  </span>
                </Link>
              );
            })}
          </div>

          {/* time grid */}
          <div className="relative grid grid-cols-[56px_repeat(7,1fr)]" style={{ height: hoursShown.length * HOUR_PX }}>
            <div className="relative">
              {hoursShown.map((h, i) => (
                <span
                  key={h}
                  className="absolute right-2 -translate-y-1/2 text-[11px] font-semibold text-muted"
                  style={{ top: i * HOUR_PX }}
                >
                  {i === 0 ? "" : hourLabel(h)}
                </span>
              ))}
            </div>
            {dayInfo.map((d) => {
              const lanes = layout(d.items.map((i) => ({ id: i.a.booking.id, start: i.start, end: i.end })));
              return (
                <div
                  key={d.key}
                  className="relative border-l border-line bg-[repeating-linear-gradient(135deg,var(--color-canvas),var(--color-canvas)_6px,var(--color-line)_6px,var(--color-line)_7px)]"
                >
                  {/* open hours */}
                  {d.open.map((o, i) => (
                    <div
                      key={i}
                      className="absolute inset-x-0 bg-surface"
                      style={{ top: top(o.start), height: (o.end - o.start) * PX }}
                    />
                  ))}
                  {/* hour lines */}
                  {hoursShown.map((h, i) => (
                    <div key={h} className="absolute inset-x-0 border-t border-line/70" style={{ top: i * HOUR_PX }} />
                  ))}
                  {/* bookings */}
                  {d.items.map(({ a, start, end }) => (
                    <BookingBlock
                      key={a.booking.id}
                      item={a}
                      tz={tz}
                      top={top(start)}
                      height={Math.max(22, (end - start) * PX - 2)}
                      lane={lanes.get(a.booking.id)!}
                      dateKey={d.key}
                    />
                  ))}
                  {/* now */}
                  {d.key === todayKey && nowMin >= firstHour * 60 && nowMin <= lastHour * 60 ? (
                    <div className="pointer-events-none absolute inset-x-0 z-20" style={{ top: top(nowMin) }}>
                      <span className="absolute -left-1 -top-1 size-2.5 rounded-full bg-alert" />
                      <span className="block h-0.5 bg-alert" />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded border border-line bg-surface" /> Open hours
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded bg-[repeating-linear-gradient(135deg,var(--color-canvas),var(--color-canvas)_3px,var(--color-line)_3px,var(--color-line)_4px)]" />{" "}
          Closed
        </span>
        <span>Times in {tz.replace(/_/g, " ")}. Click a day for check-in and payments.</span>
      </p>
    </>
  );
}

function BookingBlock({
  item,
  tz,
  top,
  height,
  lane,
  dateKey,
}: {
  item: AgendaItem;
  tz: string;
  top: number;
  height: number;
  lane: { lane: number; lanes: number };
  dateKey: string;
}) {
  const { booking, client, service } = item;
  const width = 100 / lane.lanes;
  const pending = booking.status === "pending_approval";
  const start = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz }).format(
    booking.startAt,
  );
  return (
    <Link
      href={`/app?date=${dateKey}`}
      title={`${start} · ${client.name} · ${service.name}`}
      className={`absolute z-10 overflow-hidden rounded-[8px] border-l-[3px] px-1.5 py-1 text-[11px] leading-tight shadow-sm transition-shadow hover:z-30 hover:shadow-md ${
        pending ? "border-dashed" : ""
      }`}
      style={{
        top: top + 1,
        height,
        left: `calc(${lane.lane * width}% + 2px)`,
        width: `calc(${width}% - 4px)`,
        borderLeftColor: service.color,
        background: `color-mix(in srgb, ${service.color} 14%, var(--color-surface))`,
      }}
    >
      <span className="block truncate font-bold text-ink">{client.name}</span>
      {height > 34 ? (
        <span className="block truncate text-muted">
          {start} · {service.name}
        </span>
      ) : null}
      {pending && height > 48 ? <span className="mt-0.5 block font-bold text-ink">To approve</span> : null}
      {booking.attendance === "arrived" && height > 48 ? (
        <span className="mt-0.5 block font-bold text-success">Arrived</span>
      ) : null}
    </Link>
  );
}

export default function CalendarPage(props: PageProps<"/app/calendar">) {
  return (
    <>
      <PageHeader
        title="Calendar"
        actions={
          <Link href="/app/bookings/new" className="btn-primary btn-sm">
            <Plus size={16} /> Add booking
          </Link>
        }
      />
      <Suspense fallback={<PageSkeleton />}>
        <Week searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
