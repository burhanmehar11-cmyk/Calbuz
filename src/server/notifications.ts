import "server-only";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { bookings, businesses, clients, notifications, services } from "@/db/schema";
import { formatDate, formatTime } from "@/lib/time";

/** The owner's bell: things clients did that need a look, and CalBuz support replies. Best effort. */
export async function notify(n: { businessId: string; kind: string; title: string; body?: string | null; href?: string | null }) {
  try {
    await db.insert(notifications).values({
      businessId: n.businessId,
      kind: n.kind,
      title: n.title.slice(0, 160),
      body: n.body?.slice(0, 300) ?? null,
      href: n.href ?? null,
    });
  } catch (err) {
    console.error("[notifications] insert failed", n.kind, err);
  }
}

export type BookingNotice = "booked" | "requested" | "cancelled" | "rescheduled" | "paid";

const TITLES: Record<BookingNotice, (name: string) => string> = {
  booked: (n) => `New booking from ${n}`,
  requested: (n) => `${n} asked to book`,
  cancelled: (n) => `${n} cancelled`,
  rescheduled: (n) => `${n} moved their booking`,
  paid: (n) => `${n} says they've paid`,
};

const HREF: Record<BookingNotice, (name: string) => string> = {
  booked: (n) => `/app/bookings?q=${encodeURIComponent(n)}`,
  requested: () => "/app/bookings?view=pending",
  cancelled: (n) => `/app/bookings?view=cancelled&q=${encodeURIComponent(n)}`,
  rescheduled: (n) => `/app/bookings?q=${encodeURIComponent(n)}`,
  paid: () => "/app/bookings?view=payments",
};

/** A client booked, cancelled, moved or paid: one line with the service and time. */
export async function notifyBooking(bookingId: string, kind: BookingNotice) {
  try {
    const row = await db
      .select({ booking: bookings, client: clients.name, service: services.name })
      .from(bookings)
      .innerJoin(clients, eq(clients.id, bookings.clientId))
      .innerJoin(services, eq(services.id, bookings.serviceId))
      .where(eq(bookings.id, bookingId))
      .then((r) => r[0]);
    if (!row) return;
    const business = await db.query.businesses.findFirst({ where: eq(businesses.id, row.booking.businessId) });
    if (!business) return;
    const tz = business.timezone;
    await notify({
      businessId: row.booking.businessId,
      kind: `booking.${kind}`,
      title: TITLES[kind](row.client),
      body: `${row.service} · ${formatDate(row.booking.startAt, tz)}, ${formatTime(row.booking.startAt, tz)}`,
      href: HREF[kind](row.client),
    });
  } catch (err) {
    console.error("[notifications] booking notice failed", bookingId, err);
  }
}

export async function listNotifications(businessId: string, limit = 20) {
  return db
    .select()
    .from(notifications)
    .where(eq(notifications.businessId, businessId))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
}

export async function unreadCount(businessId: string): Promise<number> {
  const [r] = await db
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.businessId, businessId), isNull(notifications.readAt)));
  return r?.n ?? 0;
}

export async function markAllRead(businessId: string) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.businessId, businessId), isNull(notifications.readAt)));
}
