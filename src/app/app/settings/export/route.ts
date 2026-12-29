import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookings, clients, members, services, staff, weeklyHours } from "@/db/schema";
import { recordEventSafe } from "@/server/activity";
import { requireBusiness } from "@/server/auth";
import { commissionRows } from "@/server/commission";
import { copiesFor } from "@/server/copies";
import { giftCardRows } from "@/server/gift-cards";
import { invoiceRows } from "@/server/invoices";
import { reviewRows } from "@/server/reviews";
import { roomsWithServices } from "@/server/rooms";
import { waitlistRows, wishedExtras } from "@/server/waitlist";

/** Everything a workspace holds, as one JSON file the owner can keep or move elsewhere. Secrets are left out. */
export async function GET() {
  const { user, business: b } = await requireBusiness();
  const [svc, people, hours, cl, bk, mem, waiting, copies, said, shared, gifts, bills, pay] = await Promise.all([
    db.select().from(services).where(eq(services.businessId, b.id)).orderBy(asc(services.sortOrder)),
    db.select({ id: staff.id, name: staff.name, phone: staff.phone, active: staff.active, slug: staff.slug }).from(staff).where(eq(staff.businessId, b.id)),
    db.select().from(weeklyHours).where(eq(weeklyHours.businessId, b.id)),
    db.select().from(clients).where(eq(clients.businessId, b.id)).orderBy(asc(clients.createdAt)),
    db.select().from(bookings).where(eq(bookings.businessId, b.id)).orderBy(asc(bookings.startAt)),
    db.select({ id: members.id, email: members.email, name: members.name, externalId: members.externalId, active: members.active, createdAt: members.createdAt })
      .from(members).where(eq(members.businessId, b.id)).orderBy(asc(members.createdAt)),
    waitlistRows(b.id),
    copiesFor(b.id),
    reviewRows(b.id),
    roomsWithServices(b.id),
    giftCardRows(b.id),
    invoiceRows(b.id),
    commissionRows(b.id),
  ]);
  const data = {
    exportedAt: new Date().toISOString(),
    owner: { name: user.name, email: user.email },
    business: {
      name: b.name, slug: b.slug, description: b.description, country: b.country, timezone: b.timezone, currency: b.currency,
      whatsappNumber: b.whatsappNumber, address: b.address, plan: b.plan, customDomain: b.customDomain, createdAt: b.createdAt,
    },
    weeklyHours: hours.map(({ weekday, startMinute, endMinute, staffId }) => ({ weekday, startMinute, endMinute, staffId })),
    services: svc,
    staff: people,
    clients: cl,
    // Private manage links stay out of the file.
    bookings: bk.map(({ manageToken: _m, ...rest }) => rest),
    members: mem,
    waitingList: waiting.map(({ entry: e, service, person }) => ({
      service: service.name, extras: wishedExtras(e, service, b), person, name: e.name, email: e.email, phone: e.phone, fromDate: e.fromDate, toDate: e.toDate, partOfDay: e.partOfDay,
      class: e.startAt, timezone: e.timezone, status: e.status, emailed: e.toldCount, joinedAt: e.createdAt,
    })),
    emailCopies: copies.map(({ email, status, serviceIds, staffIds, askedAt }) => ({ email, status, serviceIds, staffIds, askedAt })),
    reviews: said,
    rooms: shared.map((r) => ({ name: r.name, quantity: r.quantity, neededFor: r.services.map((s) => ({ service: s.name, needed: s.needed })) })),
    // Their codes and links are as good as money, so they stay out of the file too.
    giftCards: gifts,
    invoices: bills,
    commission: pay,
  };
  await recordEventSafe({
    key: "workspace.exported", category: "customer", businessId: b.id, actor: { type: "user", id: user.id },
    channel: "web", result: "ok", metadata: { bookings: bk.length, clients: cl.length },
  });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="calbuz-${b.slug}-export.json"`,
      "Cache-Control": "no-store",
    },
  });
}
