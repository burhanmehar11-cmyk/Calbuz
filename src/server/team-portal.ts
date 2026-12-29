import "server-only";
import { cache } from "react";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { businesses, staff } from "@/db/schema";

/** The team member whose schedule this login opens (/m/staff), with their business. Only while it's on Team. */
export const portalMember = cache(async (userId: string) => {
  const [member] = await db
    .select({ person: staff, business: businesses })
    .from(staff)
    .innerJoin(businesses, eq(businesses.id, staff.businessId))
    .where(and(eq(staff.portalTokenHash, "member:" + userId), eq(staff.active, true), eq(businesses.plan, "business"), isNull(businesses.suspendedAt)));
  return member ?? null;
});
