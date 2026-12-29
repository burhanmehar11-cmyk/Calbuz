import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { CalendarDays, ChevronDown, Download, Plus, Search } from "lucide-react";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { Tabs } from "@/components/tabs";
import { isDeposit } from "@/lib/booking-price";
import { formatMoney } from "@/lib/money";
import { dateKeyInZone, formatDateKey, formatTime } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { loadTemplates } from "@/server/messages";
import { pendingClaimCount } from "@/server/payments/manual";
import {
  BOOKING_VIEWS,
  bookingsForView,
  noShowCounts,
  parseBookingView,
  pendingApprovals,
  teamOf,
  type AgendaItem,
} from "@/server/owner";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { services } from "@/db/schema";
import { BookingCard } from "../booking-card";
import { EventTypeFilter } from "./event-type-filter";

export const metadata: Metadata = { title: "Bookings" };

const KIND_LABEL: Record<string, string | undefined> = { group: "Group", package: "Package" };

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });

function dayHeading(key: string, todayKey: string) {
  if (key === todayKey) return "Today";
  const [y, m, d] = key.split("-").map(Number);
  const weekday = WEEKDAY.format(new Date(Date.UTC(y, m - 1, d, 12)));
  return `${weekday}, ${formatDateKey(key).split(", ")[1]}`;
}

function StatusPill({ item }: { item: AgendaItem }) {
  const { booking } = item;
  if (item.claim) return <span className="badge bg-accent text-night">Payment to check</span>;
  if (booking.status === "cancelled") return <span className="badge bg-line text-ink">Cancelled</span>;
  if (booking.status === "pending_approval") return <span className="badge bg-accent text-night">To approve</span>;
  if (booking.attendance === "no_show") return <span className="badge bg-alert text-white">No-show</span>;
  if (booking.attendance === "arrived") return <span className="badge bg-success text-white">Arrived</span>;
  if (booking.paymentStatus === "due")
    return <span className="badge bg-accent/20 text-ink">{isDeposit(booking, item.service) ? "Deposit due" : "Payment due"}</span>;
  return null;
}

async function Bookings({ searchParams }: { searchParams: PageProps<"/app/bookings">["searchParams"] }) {
  const { business } = await requireBusiness();
  const sp = await searchParams;
  const view = parseBookingView(sp.view);
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80) : "";
  const now = new Date();
  const tz = business.timezone;

  const types = await db
    .select({ id: services.id, name: services.name })
    .from(services)
    .where(eq(services.businessId, business.id))
    .orderBy(asc(services.name));
  const type = typeof sp.type === "string" && types.some((t) => t.id === sp.type) ? sp.type : "";
  const typeName = types.find((t) => t.id === type)?.name;

  const [items, pending, claims, templates, team] = await Promise.all([
    bookingsForView(business.id, view, now, q, type || undefined),
    pendingApprovals(business.id, now),
    pendingClaimCount(business.id),
    loadTemplates(business),
    teamOf(business),
  ]);
  const noShows = await noShowCounts(business.id, items.map((i) => i.client.id));

  const groups = new Map<string, AgendaItem[]>();
  for (const item of items) {
    const key = dateKeyInZone(item.booking.startAt, tz);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const todayKey = dateKeyInZone(now, tz);
  const hrefFor = (v: string) => {
    const p = new URLSearchParams();
    if (v !== "upcoming") p.set("view", v);
    if (type) p.set("type", type);
    const qs = p.toString();
    return `/app/bookings${qs ? `?${qs}` : ""}`;
  };
  const exportHref = `/app/bookings/export?view=${view}${q ? `&q=${encodeURIComponent(q)}` : ""}${type ? `&type=${type}` : ""}`;

  return (
    <>
      <Tabs
        label="Bookings"
        tabs={BOOKING_VIEWS.map((v) => ({
          href: hrefFor(v.id),
          label: v.label,
          active: view === v.id,
          count: v.id === "pending" ? pending.length : v.id === "payments" ? claims : undefined,
        }))
          // The payments tab shows up once a client says they paid (or while it's open).
          .filter((t, i) => BOOKING_VIEWS[i].id !== "payments" || claims > 0 || view === "payments")}
        right={
          <Link href="/app/calendar" className="inline-flex items-center gap-1.5 text-sm font-bold text-brand">
            <CalendarDays size={16} /> Calendar view
          </Link>
        }
      />

      <div className="overflow-hidden rounded-[16px] border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3.5">
          <form className="relative w-full max-w-xs" action="/app/bookings">
            {view !== "upcoming" ? <input type="hidden" name="view" value={view} /> : null}
            {type ? <input type="hidden" name="type" value={type} /> : null}
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search name, phone, service or #code"
              aria-label="Search bookings"
              className="field rounded-full py-2 pl-10 text-sm"
            />
          </form>
          {types.length > 1 ? <EventTypeFilter types={types} current={type} /> : null}
          <p className="text-sm text-muted">
            {items.length === 0 ? "No bookings" : `Showing ${items.length} booking${items.length === 1 ? "" : "s"}`}
            {view === "past" ? " from the last 90 days" : view === "upcoming" ? " in the next 90 days" : ""}
          </p>
          <a href={exportHref} className="btn-secondary btn-sm ml-auto">
            <Download size={15} /> Export
          </a>
        </div>

        {items.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-bold text-ink">
              {q
                ? `Nothing matches “${q}”${typeName ? ` in ${typeName}` : ""}.`
                : typeName
                  ? `No ${typeName} bookings here.`
                : view === "pending"
                  ? "No requests waiting for approval."
                  : view === "payments"
                    ? "No payments to check."
                  : view === "upcoming"
                    ? "No upcoming bookings yet."
                    : "Nothing here."}
            </p>
            {view === "upcoming" && !q ? (
              <p className="mt-1 text-sm text-muted">Share your booking link, or add a walk-in yourself.</p>
            ) : null}
          </div>
        ) : (
          [...groups.entries()].map(([date, list]) => (
            <section key={date}>
              <h2 className="flex items-center justify-between border-b border-line bg-canvas px-5 py-2.5 text-sm font-bold text-ink">
                {dayHeading(date, todayKey)}
                <span className="font-semibold text-muted">
                  {list.length} booking{list.length === 1 ? "" : "s"}
                </span>
              </h2>
              <ul className="divide-y divide-line">
                {list.map((item) => {
                  const { booking, client, service, staffName } = item;
                  const due = Math.max(0, booking.amountDueMinor - booking.amountPaidMinor);
                  return (
                    <li key={booking.id}>
                      <details className="group" open={view === "pending" || view === "payments"}>
                        <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 hover:bg-canvas/60 [&::-webkit-details-marker]:hidden">
                          <span className="hidden w-52 shrink-0 items-center gap-2.5 whitespace-nowrap sm:flex">
                            <span className="size-3 shrink-0 rounded-full" style={{ background: service.color }} />
                            <span className="font-mono text-[13px] font-medium text-ink">
                              {formatTime(booking.startAt, tz)} – {formatTime(booking.endAt, tz)}
                            </span>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-ink">{client.name}</span>
                              <span
                                data-testid="event-type"
                                className="inline-flex max-w-[14rem] items-center gap-1.5 truncate rounded-full border border-line bg-canvas px-2 py-0.5 text-xs font-semibold text-ink"
                              >
                                <span className="size-2 shrink-0 rounded-full sm:hidden" style={{ background: service.color }} />
                                <span className="truncate">{service.name}</span>
                                {KIND_LABEL[service.kind] ? <span className="font-medium text-muted">· {KIND_LABEL[service.kind]}</span> : null}
                              </span>
                              <StatusPill item={item} />
                            </span>
                            <span className="block truncate text-sm text-muted">
                              <span className="sm:hidden">{formatTime(booking.startAt, tz)} · </span>
                              {service.durationMinutes} min
                              {staffName ? ` with ${staffName}` : ""}
                              {due > 0 && booking.status !== "cancelled"
                                ? ` · ${formatMoney(due, business.currency)} to collect`
                                : ""}
                            </span>
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-muted group-open:text-brand">
                            <span className="hidden sm:inline">Details</span>
                            <ChevronDown size={16} className="transition-transform group-open:rotate-180" />
                          </span>
                        </summary>
                        <div className="border-t border-dashed border-line bg-canvas/40 sm:pl-[14rem]">
                          <BookingCard
                            item={item}
                            business={business}
                            templates={templates}
                            language={business.defaultLanguage}
                            noShows={noShows.get(client.id) ?? 0}
                            showAttendance={date <= todayKey}
                            team={team}
                            now={now}
                            bare
                          />
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </>
  );
}

export default function BookingsPage(props: PageProps<"/app/bookings">) {
  return (
    <>
      <PageHeader
        title="Bookings"
        subtitle="Everything booked online, by phone or at the desk."
        actions={
          <Link href="/app/bookings/new" className="btn-primary btn-sm">
            <Plus size={16} /> Add booking
          </Link>
        }
      />
      <Suspense fallback={<PageSkeleton />}>
        <Bookings searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
