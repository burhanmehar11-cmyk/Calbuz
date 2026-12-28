import "server-only";
import { and, asc, eq, gt, gte, lt } from "drizzle-orm";
import { db } from "@/db";
import { businesses, bookings, services } from "@/db/schema";
import { sha256 } from "@/lib/password";
import { hasPro, hasTeam } from "@/lib/access";

// The REST API and MCP recheck the same revocable key on every request. MCP only reads; REST can also manage members.
export async function bookingsAccount(request: Request) {
  const key = request.headers.get("authorization")?.match(/^Bearer (cb_[\w-]{32,64})$/)?.[1];
  if (!key) return null;
  const account = await db.query.businesses.findFirst({
    where: eq(businesses.apiKeyHash, sha256(key)),
    columns: {
      suspendedAt: true, id: true, slug: true, timezone: true, plan: true, trialEndsAt: true, paddleSubscriptionId: true,
      customDomain: true, customDomainLiveAt: true,
    },
  });
  if (!account || account.suspendedAt || !hasPro(account)) return null;
  return { ...account, team: hasTeam(account) };
}

export async function readBookings(businessId: string, after: number, range?: { from: Date; until: Date }) {
  const rows = await db
    .select({
      id: bookings.id,
      code: bookings.code,
      status: bookings.status,
      serviceId: bookings.serviceId,
      service: services.name,
      start: bookings.startAt,
      end: bookings.endAt,
      staffId: bookings.staffId,
    })
    .from(bookings)
    .innerJoin(services, and(eq(bookings.serviceId, services.id), eq(services.businessId, businessId)))
    .where(and(
      eq(bookings.businessId, businessId),
      gt(bookings.code, after),
      range && gte(bookings.startAt, range.from),
      range && lt(bookings.startAt, range.until),
    ))
    .orderBy(asc(bookings.code))
    .limit(101);
  return { bookings: rows.slice(0, 100), next: rows.length > 100 ? rows[99].code : null };
}
