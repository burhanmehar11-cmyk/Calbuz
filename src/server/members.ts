import "server-only";
import { and, count, eq, gte, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import type { Tx } from "@/db/create";
import { bookings, members, type Business, type Member, type Service } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { MEMBER_TOKEN, memberPrice, quarterOf } from "@/lib/members";
import { randomToken } from "@/lib/password";
import { clientUrl } from "./messages";

/** Most members one workspace holds. */
export const MEMBER_LIMIT = 50_000;

export const memberLink = (business: Parameters<typeof clientUrl>[0], m: Pick<Member, "linkToken">) => clientUrl(business, `/${business.slug}/m/${m.linkToken}`);

/** The active member behind a personal link, if the workspace's plan includes members. */
export async function memberByToken(business: Business, token: string | null | undefined) {
  if (!token || !MEMBER_TOKEN.test(token) || !hasPro(business)) return null;
  const m = await db.query.members.findFirst({ where: and(eq(members.linkToken, token), eq(members.businessId, business.id)) });
  return m?.active ? m : null;
}

export type MemberInput = { email: string; name: string; externalId?: string | null; active?: boolean };

/** Adds a member, or updates the one with this email. Their link stays the same. */
export async function upsertMember(businessId: string, input: MemberInput) {
  const email = input.email.trim().toLowerCase();
  const [m] = await db
    .insert(members)
    .values({ businessId, email, name: input.name.trim(), externalId: input.externalId ?? null, active: input.active ?? true, linkToken: randomToken(24) })
    .onConflictDoUpdate({
      target: [members.businessId, members.email],
      set: {
        name: input.name.trim(),
        ...(input.externalId !== undefined ? { externalId: input.externalId } : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
        updatedAt: new Date(),
      },
    })
    .returning();
  return m;
}

export function memberCount(businessId: string) {
  return db.$count(members, eq(members.businessId, businessId));
}

/** Free bookings this member has used for this service in the quarter of `at`. */
export async function freeUsed(tx: Tx | typeof db, member: Member, service: Service, at: Date, timeZone: string) {
  const q = quarterOf(at, timeZone);
  const [row] = await tx
    .select({ n: count() })
    .from(bookings)
    .where(and(
      eq(bookings.memberId, member.id), eq(bookings.serviceId, service.id), eq(bookings.memberPerk, "free"),
      ne(bookings.status, "cancelled"), gte(bookings.startAt, q.start), lt(bookings.startAt, q.end),
    ));
  return row?.n ?? 0;
}

/** What the member pays for a booking at `at`, counted inside the booking's transaction. */
export async function memberQuote(tx: Tx | typeof db, member: Member, service: Service, at: Date, timeZone: string) {
  return memberPrice(service, await freeUsed(tx, member, service, at, timeZone));
}

export function apiMember(business: Parameters<typeof clientUrl>[0], m: Member) {
  return {
    id: m.id, email: m.email, name: m.name, externalId: m.externalId, active: m.active,
    bookingUrl: memberLink(business, m), createdAt: m.createdAt, updatedAt: m.updatedAt,
  };
}
