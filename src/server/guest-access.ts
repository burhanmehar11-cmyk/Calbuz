import "server-only";
import { and, eq, isNull, lte, ne } from "drizzle-orm";
import type { DbLike } from "@/db/create";
import { bookings, businesses } from "@/db/schema";
import { guestWaitMs } from "@/lib/workspace-safety";

// Only public appointments count. An imported list or a future booking cannot
// unlock bulk delivery. Check on the form, at submission and at dispatch.
export async function canInviteGuests(conn: DbLike, businessId: string, now = new Date()) {
  const [history] = await conn.select({ id: bookings.id }).from(bookings)
    .innerJoin(businesses, eq(bookings.businessId, businesses.id))
    .where(and(eq(businesses.id, businessId), isNull(businesses.suspendedAt),
      lte(businesses.createdAt, new Date(now.getTime() - guestWaitMs)),
      eq(bookings.status, "confirmed"), eq(bookings.source, "online"),
      ne(bookings.attendance, "no_show"), lte(bookings.endAt, now))).limit(1);
  return Boolean(history);
}
