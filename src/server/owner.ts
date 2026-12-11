import "server-only";
import { and, asc, count, desc, eq, gte, ilike, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { bookings, clients, services, staff, type Business } from "@/db/schema";
import { addDaysToKey, zonedToUtc } from "@/lib/time";

export function dayBounds(business: Business, dateKey: string) {
  return {
    start: zonedToUtc(dateKey, 0, business.timezone),
    end: zonedToUtc(addDaysToKey(dateKey, 1), 0, business.timezone),
  };
}

const agendaColumns = {
  booking: bookings,
  client: clients,
  service: services,
  staffName: staff.name,
};

/** Bookings with client, service and staff, between two instants. */
export async function agendaBetween(
  businessId: string,
  from: Date,
  to: Date,
  opts: { includeCancelled?: boolean; order?: "asc" | "desc" } = {},
) {
  return db
    .select(agendaColumns)
    .from(bookings)
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .leftJoin(staff, eq(staff.id, bookings.staffId))
    .where(
      and(
        eq(bookings.businessId, businessId),
        gte(bookings.startAt, from),
        lt(bookings.startAt, to),
        opts.includeCancelled ? undefined : ne(bookings.status, "cancelled"),
      ),
    )
    .orderBy(opts.order === "desc" ? desc(bookings.startAt) : asc(bookings.startAt));
}

export type AgendaItem = Awaited<ReturnType<typeof agendaBetween>>[number];

export async function pendingApprovals(businessId: string, now: Date) {
  return db
    .select(agendaColumns)
    .from(bookings)
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .leftJoin(staff, eq(staff.id, bookings.staffId))
    .where(
      and(
        eq(bookings.businessId, businessId),
        eq(bookings.status, "pending_approval"),
        gte(bookings.endAt, now),
      ),
    )
    .orderBy(asc(bookings.startAt));
}

export async function bookingCounts(businessId: string) {
  const [row] = await db
    .select({
      total: count(),
      paid: sql<number>`count(*) filter (where ${bookings.amountPaidMinor} > 0)`.mapWith(Number),
    })
    .from(bookings)
    .where(and(eq(bookings.businessId, businessId), ne(bookings.status, "cancelled")));
  return row ?? { total: 0, paid: 0 };
}

/** Clients with visit, no-show and next-booking stats. */
export async function clientsWithStats(
  businessId: string,
  now: Date,
  opts: { q?: string; filter?: "all" | "upcoming" | "no_shows" } = {},
) {
  // Raw SQL params can't be Date objects with postgres.js; pass an ISO string.
  const at = sql`${now.toISOString()}::timestamptz`;
  const visits = sql<number>`count(${bookings.id}) filter (where ${bookings.status} <> 'cancelled' and ${bookings.startAt} < ${at})`.mapWith(Number);
  const noShows = sql<number>`count(${bookings.id}) filter (where ${bookings.attendance} = 'no_show')`.mapWith(Number);
  const nextVisit = sql<Date | null>`min(${bookings.startAt}) filter (where ${bookings.status} <> 'cancelled' and ${bookings.startAt} >= ${at})`.mapWith(
    (v) => (v ? new Date(v) : null),
  );
  const lastVisit = sql<Date | null>`max(${bookings.startAt}) filter (where ${bookings.status} <> 'cancelled' and ${bookings.startAt} < ${at})`.mapWith(
    (v) => (v ? new Date(v) : null),
  );

  const q = opts.q?.trim().replace(/[%_\\]/g, "\\$&");
  const rows = await db
    .select({ client: clients, visits, noShows, nextVisit, lastVisit })
    .from(clients)
    .leftJoin(bookings, eq(bookings.clientId, clients.id))
    .where(
      and(
        eq(clients.businessId, businessId),
        q
          ? or(ilike(clients.name, `%${q}%`), ilike(clients.phone, `%${q.replace(/\D/g, "") || q}%`))
          : undefined,
      ),
    )
    .groupBy(clients.id)
    .orderBy(asc(clients.name));

  if (opts.filter === "upcoming") return rows.filter((r) => r.nextVisit);
  if (opts.filter === "no_shows") return rows.filter((r) => r.noShows > 0);
  return rows;
}

/** No-show counts for a set of clients, to flag repeat no-shows on the agenda. */
export async function noShowCounts(businessId: string, clientIds: string[]) {
  if (clientIds.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ clientId: bookings.clientId, n: count() })
    .from(bookings)
    .where(and(eq(bookings.businessId, businessId), eq(bookings.attendance, "no_show")))
    .groupBy(bookings.clientId);
  return new Map(rows.filter((r) => clientIds.includes(r.clientId)).map((r) => [r.clientId, r.n]));
}

export const BOOKING_VIEWS = [
  { id: "upcoming", label: "Upcoming" },
  { id: "pending", label: "To approve" },
  { id: "past", label: "Past" },
  { id: "cancelled", label: "Cancelled" },
] as const;
export type BookingView = (typeof BOOKING_VIEWS)[number]["id"];

export function parseBookingView(v: unknown): BookingView {
  return BOOKING_VIEWS.some((x) => x.id === v) ? (v as BookingView) : "upcoming";
}

/** The bookings behind each tab of the Bookings page (and its CSV export). */
export async function bookingsForView(businessId: string, view: BookingView, now: Date, q?: string) {
  const DAY = 86_400_000;
  let items: AgendaItem[];
  if (view === "pending") items = await pendingApprovals(businessId, now);
  else if (view === "past") items = await agendaBetween(businessId, new Date(now.getTime() - 90 * DAY), now, { order: "desc" });
  else if (view === "cancelled")
    items = (
      await agendaBetween(businessId, new Date(now.getTime() - 90 * DAY), new Date(now.getTime() + 365 * DAY), {
        includeCancelled: true,
        order: "desc",
      })
    ).filter((i) => i.booking.status === "cancelled");
  else items = await agendaBetween(businessId, now, new Date(now.getTime() + 90 * DAY));

  const needle = q?.trim().toLowerCase();
  if (!needle) return items;
  return items.filter((i) =>
    [i.client.name, i.client.phone, i.client.email, i.service.name, String(i.booking.code)]
      .filter(Boolean)
      .some((v) => v!.toLowerCase().includes(needle)),
  );
}
