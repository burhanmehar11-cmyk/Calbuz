import "server-only";
import { cache } from "react";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { businesses, services, singleUseLinks, type Business, type Service, type SingleUseLink } from "@/db/schema";
import { isValidBusinessSlug } from "@/lib/slug";

export const getBusinessBySlug = cache(async (slug: string) => {
  if (!isValidBusinessSlug(slug)) return null;
  return (await db.query.businesses.findFirst({ where: eq(businesses.slug, slug) })) ?? null;
});

export const getActiveServices = cache(async (businessId: string) =>
  db.query.services.findMany({
    where: and(eq(services.businessId, businessId), eq(services.active, true)),
    orderBy: [asc(services.sortOrder), asc(services.name)],
  }),
);

export const getActiveService = cache(async (businessId: string, slug: string) => {
  return (
    (await db.query.services.findFirst({
      where: and(eq(services.businessId, businessId), eq(services.slug, slug), eq(services.active, true)),
    })) ?? null
  );
});

/** An unused single-use link with its business and service (the service may be hidden). */
export const getOpenSingleUseLink = cache(async (token: string) => {
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(token)) return null;
  const link = await db.query.singleUseLinks.findFirst({
    where: and(eq(singleUseLinks.token, token), isNull(singleUseLinks.usedAt)),
  });
  if (!link) return null;
  const [business, service] = await Promise.all([
    db.query.businesses.findFirst({ where: eq(businesses.id, link.businessId) }),
    db.query.services.findFirst({ where: eq(services.id, link.serviceId) }),
  ]);
  if (!business || !service) return null;
  return { link, business, service };
});

export interface BookingTarget {
  business: Business;
  service: Service;
  link: SingleUseLink | null;
}

/** The business and service a booking is for: by public slugs, or by a single-use link token. */
export async function resolveBookingTarget(q: {
  business?: string | null;
  service?: string | null;
  link?: string | null;
}): Promise<BookingTarget | null> {
  if (q.link) return getOpenSingleUseLink(q.link);
  const business = await getBusinessBySlug(q.business ?? "");
  const service = business ? await getActiveService(business.id, q.service ?? "") : null;
  return business && service ? { business, service, link: null } : null;
}
