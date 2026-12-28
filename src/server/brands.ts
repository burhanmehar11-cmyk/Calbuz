import "server-only";
import { cookies } from "next/headers";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import type { Tx } from "@/db/create";
import { businesses, type Business } from "@/db/schema";
import { hasTeam } from "@/lib/access";
import { WORKSPACE_COOKIE } from "./auth";

/** Brands (workspaces) one owner can have, the main one included. A Team plan feature. */
export const BRAND_LIMIT = 5;

export type BrandSummary = Pick<Business, "id" | "name" | "slug" | "logoId" | "brandOf" | "plan" | "trialEndsAt" | "paddleSubscriptionId" | "customDomain" | "customDomainLiveAt">;

export function listBrands(ownerId: string): Promise<BrandSummary[]> {
  return db.query.businesses.findMany({
    where: eq(businesses.ownerId, ownerId),
    orderBy: [asc(businesses.createdAt), asc(businesses.id)],
    columns: {
      id: true, name: true, slug: true, logoId: true, brandOf: true, plan: true,
      trialEndsAt: true, paddleSubscriptionId: true, customDomain: true, customDomainLiveAt: true,
    },
  });
}

/** Shows another of the owner's brands in the app from now on. Ignores one that isn't theirs. */
export async function openBrand(ownerId: string, id: unknown) {
  const own = z.uuid().safeParse(id).success
    ? await db.query.businesses.findFirst({ where: and(eq(businesses.id, id as string), eq(businesses.ownerId, ownerId)), columns: { id: true } })
    : null;
  if (own) (await cookies()).set(WORKSPACE_COOKIE, own.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 400 * 86_400 });
}

/** The workspace that pays (or holds the plan) for an owner's brands. */
export function mainOf<T extends Pick<Business, "id" | "brandOf">>(brands: T[]): T | undefined {
  return brands.find((b) => !b.brandOf) ?? brands[0];
}

export function brandRoom(brands: Pick<Business, "id" | "brandOf" | "plan">[]) {
  const main = mainOf(brands);
  if (!main || !hasTeam(main)) return { ok: false as const, reason: "team" as const };
  if (brands.length >= BRAND_LIMIT) return { ok: false as const, reason: "limit" as const };
  return { ok: true as const, main };
}

/** Keeps every brand on its main workspace's plan. Call wherever a main workspace's plan changes. */
export async function syncBrandPlans(tx: Tx | typeof db, mainId: string, plan: Business["plan"]) {
  await tx.update(businesses).set({ plan }).where(eq(businesses.brandOf, mainId));
}
