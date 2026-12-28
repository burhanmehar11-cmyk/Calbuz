import { effectiveBusiness, canOffer } from "@/lib/access";
import "server-only";
import { getBookingByToken, packageBalance } from "./bookings";
import { cache } from "react";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { businesses, services, singleUseLinks, type Business, type Member, type Service, type SingleUseLink } from "@/db/schema";
import { memberByToken } from "./members";
import { isValidBusinessSlug } from "@/lib/slug";

export const getBusinessBySlug = cache(async (slug: string) => {
  if (!isValidBusinessSlug(slug)) return null;
  const b = await db.query.businesses.findFirst({ where: eq(businesses.slug, slug) });
  return b && !b.suspendedAt ? effectiveBusiness(b) : null;
});

/** Bookable services. Members-only ones show only to a member (through their personal link). */
export const getActiveServices = cache(async (business: Business, forMember = false) =>
  (await db.query.services.findMany({
    where: and(eq(services.businessId, business.id), eq(services.active, true)),
    orderBy: [asc(services.sortOrder), asc(services.name)],
  })).filter((s) => canOffer(business, s) && (forMember || !s.membersOnly)),
);

export const getActiveService = cache(async (business: Business, slug: string, forMember = false) => {
  const service = await db.query.services.findFirst({
    where: and(eq(services.businessId, business.id), eq(services.slug, slug), eq(services.active, true)),
  });
  return service && canOffer(business, service) && (forMember || !service.membersOnly) ? service : null;
});

/** The business a single-use link belongs to, used or not. */
export const getLinkBusiness = cache(async (token: string) => {
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(token)) return null;
  const [row] = await db
    .select({ business: businesses })
    .from(singleUseLinks)
    .innerJoin(businesses, eq(businesses.id, singleUseLinks.businessId))
    .where(eq(singleUseLinks.token, token));
  return row && !row.business.suspendedAt ? effectiveBusiness(row.business) : null;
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
  if (!business || business.suspendedAt || !service || !canOffer(business, service)) return null;
  return { link, business: effectiveBusiness(business), service };
});

export interface BookingTarget {
  business: Business;
  service: Service;
  link: SingleUseLink | null;
  /** Booking through a member's personal link. */
  member?: Member | null;
}

/** The business and service a booking is for: by public slugs, or by a single-use link token. */
export async function resolveBookingTarget(q: {
  business?: string | null;
  service?: string | null;
  link?: string | null;
  pack?: string | null;
  member?: string | null;
}): Promise<BookingTarget | null> {
  if (q.pack) {
    const data = await getBookingByToken(q.pack);
    if (q.link || !data?.booking.packageSize || !(await packageBalance(db, data.booking)).canBook) return null;
    const { business, service, booking } = data;
    return {
      business, link: null,
      service: {
        ...service, kind: "package", sessionsCount: booking.packageSize, capacity: 1,
        durationMinutes: (booking.endAt.getTime() - booking.startAt.getTime()) / 60_000,
        depositMinor: 0, priceMinor: 0, questions: [],
      },
    };
  }
  if (q.link) return getOpenSingleUseLink(q.link);
  const business = await getBusinessBySlug(q.business ?? "");
  if (!business) return null;
  const member = q.member ? await memberByToken(business, q.member) : null;
  if (q.member && !member) return null;
  const service = await getActiveService(business, q.service ?? "", !!member);
  return service ? { business, service, link: null, member } : null;
}
