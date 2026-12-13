import { and, asc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { businesses, bookings, services } from "@/db/schema";
import { sha256 } from "@/lib/password";
import { hasPro } from "@/lib/access";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const key = request.headers.get("authorization")?.match(/^Bearer (cb_[\w-]{32,64})$/)?.[1];
  const account = key && (await db.query.businesses.findFirst({ where: eq(businesses.apiKeyHash, sha256(key)) }));
  if (!account || !hasPro(account)) return Response.json({ error: "unauthorized" }, { status: 401, headers });
  const after = Number(new URL(request.url).searchParams.get("after") ?? 0);
  if (!Number.isSafeInteger(after) || after < 0 || after > 2147483647)
    return Response.json({ error: "invalid_cursor" }, { status: 400, headers });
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
    .innerJoin(services, eq(bookings.serviceId, services.id))
    .where(and(eq(bookings.businessId, account.id), gt(bookings.code, after)))
    .orderBy(asc(bookings.code))
    .limit(101);
  return Response.json({ bookings: rows.slice(0, 100), next: rows.length > 100 ? rows[99].code : null }, { headers });
}
