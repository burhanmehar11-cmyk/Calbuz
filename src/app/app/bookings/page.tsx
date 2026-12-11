import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { dateKeyInZone, formatDateKey } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { loadTemplates } from "@/server/messages";
import { agendaBetween, noShowCounts, pendingApprovals, type AgendaItem } from "@/server/owner";
import { BookingCard } from "../booking-card";

export const metadata: Metadata = { title: "Bookings" };

const VIEWS = [
  { id: "upcoming", label: "Upcoming" },
  { id: "pending", label: "To approve" },
  { id: "past", label: "Past 30 days" },
  { id: "cancelled", label: "Cancelled" },
] as const;
type View = (typeof VIEWS)[number]["id"];

async function Bookings({ searchParams }: { searchParams: PageProps<"/app/bookings">["searchParams"] }) {
  const { business } = await requireBusiness();
  const sp = await searchParams;
  const view: View = VIEWS.some((v) => v.id === sp.view) ? (sp.view as View) : "upcoming";
  const now = new Date();
  const DAY = 86_400_000;

  let items: AgendaItem[];
  if (view === "pending") items = await pendingApprovals(business.id, now);
  else if (view === "past")
    items = await agendaBetween(business.id, new Date(now.getTime() - 30 * DAY), now, { order: "desc" });
  else if (view === "cancelled")
    items = (
      await agendaBetween(business.id, new Date(now.getTime() - 30 * DAY), new Date(now.getTime() + 90 * DAY), {
        includeCancelled: true,
        order: "desc",
      })
    ).filter((i) => i.booking.status === "cancelled");
  else items = await agendaBetween(business.id, now, new Date(now.getTime() + 60 * DAY));

  const [templates, noShows] = await Promise.all([
    loadTemplates(business.id),
    noShowCounts(business.id, items.map((i) => i.client.id)),
  ]);

  const groups = new Map<string, AgendaItem[]>();
  for (const item of items) {
    const key = dateKeyInZone(item.booking.startAt, business.timezone);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const todayKey = dateKeyInZone(now, business.timezone);

  return (
    <>
      <PageHeader
        title="Bookings"
        actions={
          <Link href="/app/bookings/new" className="btn-primary btn-sm">
            <Plus size={16} /> Add booking
          </Link>
        }
      />
      <div className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4" role="tablist">
        {VIEWS.map((v) => (
          <Link
            key={v.id}
            href={v.id === "upcoming" ? "/app/bookings" : `/app/bookings?view=${v.id}`}
            role="tab"
            aria-selected={view === v.id}
            className={`btn-sm btn shrink-0 ${view === v.id ? "bg-ink text-white" : "border border-line bg-white text-ink"}`}
          >
            {v.label}
          </Link>
        ))}
      </div>
      {items.length === 0 ? (
        <p className="card p-6 text-center text-muted">
          {view === "pending" ? "No requests waiting for approval." : "Nothing here yet."}
        </p>
      ) : (
        <div className="space-y-6">
          {[...groups.entries()].map(([date, list]) => (
            <section key={date}>
              <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted">
                {date === todayKey ? "Today" : formatDateKey(date)}
              </h2>
              <ul className="space-y-3">
                {list.map((item) => (
                  <BookingCard
                    key={item.booking.id}
                    item={item}
                    business={business}
                    templates={templates}
                    language={business.defaultLanguage}
                    noShows={noShows.get(item.client.id) ?? 0}
                    showAttendance={date <= todayKey}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

export default function BookingsPage(props: PageProps<"/app/bookings">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Bookings searchParams={props.searchParams} />
    </Suspense>
  );
}
