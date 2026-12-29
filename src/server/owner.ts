import "server-only";
import { and, asc, count, desc, eq, gte, ilike, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { bookings, clients, services, staff, type BillTo, type Business } from "@/db/schema";
import { hasTeam } from "@/lib/access";
import { addDaysToKey, zonedToUtc } from "@/lib/time";

export function dayBounds(business: Business, dateKey: string) {
  return {
    start: zonedToUtc(dateKey, 0, business.timezone),
    end: zonedToUtc(addDaysToKey(dateKey, 1), 0, business.timezone),
  };
}

/** The client's "I've paid" that the owner hasn't checked yet (the latest one), if any. */
export interface PendingClaim {
  id: string;
  method: string;
  amountMinor: number;
  currency: string;
  reference: string | null;
  hasProof: boolean;
  createdAt: string;
}

const pendingClaim = sql<PendingClaim | null>`(
  select json_build_object(
    'id', c.id, 'method', c.method_label, 'amountMinor', c.amount_minor, 'currency', c.currency,
    'reference', c.reference, 'hasProof', c.proof_type is not null, 'createdAt', c.created_at
  )
  from payment_claims c
  where c.booking_id = ${bookings.id} and c.status = 'pending'
  order by c.created_at desc limit 1
)`;

const agendaColumns = {
  booking: bookings,
  client: clients,
  service: services,
  /** The host, and co-hosts of a collective booking. */
  staffName: sql<string | null>`nullif(concat_ws(', ', ${staff.name}, (
    select string_agg(s2.name, ', ' order by s2.sort_order, s2.name)
    from booking_hosts h join staff s2 on s2.id = h.staff_id
    where h.booking_id = ${bookings.id}
  )), '')`,
  /** Several people did it together. */
  together: sql<boolean>`exists (select 1 from booking_hosts h where h.booking_id = ${bookings.id})`,
  claim: pendingClaim,
  reviewed: sql<boolean>`exists (select 1 from reviews r where r.booking_id = ${bookings.id})`,
  /** People have gift cards here that can still pay for something. */
  giftCards: sql<boolean>`exists (select 1 from gift_cards g where g.business_id = ${bookings.businessId} and g.status = 'active' and g.balance_minor > 0)`,
  invoice: sql<{ label: string } | null>`(select json_build_object('label', i.label) from invoices i where i.booking_id = ${bookings.id} and i.voided_at is null)`,
  /**
   * Who this client's last invoice was for, to start the next one with. For the owner's eyes only: anyone can type
   * someone else's phone number when they book.
   */
  lastBillTo: sql<BillTo | null>`(
    select i.buyer from invoices i join bookings b2 on b2.id = i.booking_id
    where b2.client_id = ${bookings.clientId} order by i.created_at desc limit 1
  )`,
};

/** Who could have done a visit: the active people of a business with Team. */
export const teamOf = async (business: Business): Promise<{ id: string; name: string }[]> =>
  hasTeam(business)
    ? db.select({ id: staff.id, name: staff.name }).from(staff).where(and(eq(staff.businessId, business.id), eq(staff.active, true))).orderBy(asc(staff.sortOrder), asc(staff.name))
    : [];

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

/** Bookings whose client says they paid and the owner hasn't checked, oldest claim first. */
export async function claimsToCheck(businessId: string) {
  return db
    .select(agendaColumns)
    .from(bookings)
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .leftJoin(staff, eq(staff.id, bookings.staffId))
    .where(
      and(
        eq(bookings.businessId, businessId),
        sql`exists (select 1 from payment_claims c where c.booking_id = ${bookings.id} and c.status = 'pending')`,
      ),
    )
    .orderBy(asc(bookings.startAt));
}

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
  { id: "payments", label: "Payments to check" },
  { id: "past", label: "Past" },
  { id: "cancelled", label: "Cancelled" },
] as const;
export type BookingView = (typeof BOOKING_VIEWS)[number]["id"];

export function parseBookingView(v: unknown): BookingView {
  return BOOKING_VIEWS.some((x) => x.id === v) ? (v as BookingView) : "upcoming";
}

/** The bookings behind each tab of the Bookings page (and its CSV export). */
export async function bookingsForView(businessId: string, view: BookingView, now: Date, q?: string, serviceId?: string) {
  const DAY = 86_400_000;
  let items: AgendaItem[];
  if (view === "pending") items = await pendingApprovals(businessId, now);
  else if (view === "payments") items = await claimsToCheck(businessId);
  else if (view === "past") items = await agendaBetween(businessId, new Date(now.getTime() - 90 * DAY), now, { order: "desc" });
  else if (view === "cancelled")
    items = (
      await agendaBetween(businessId, new Date(now.getTime() - 90 * DAY), new Date(now.getTime() + 365 * DAY), {
        includeCancelled: true,
        order: "desc",
      })
    ).filter((i) => i.booking.status === "cancelled");
  else items = await agendaBetween(businessId, now, new Date(now.getTime() + 90 * DAY));

  if (serviceId) items = items.filter((i) => i.service.id === serviceId);
  const needle = q?.trim().toLowerCase();
  if (!needle) return items;
  return items.filter((i) =>
    [i.client.name, i.client.phone, i.client.email, i.service.name, String(i.booking.code)]
      .filter(Boolean)
      .some((v) => v!.toLowerCase().includes(needle)),
  );
}
