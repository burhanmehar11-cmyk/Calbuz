import "server-only";
import { and, asc, desc, eq, gte, lt, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { bookings, clients, commissions, services, staff, type Business } from "@/db/schema";
import { commissionLines, sameTerms, visitWorth, type CommissionLine, type DatedTerms, type DoneVisit } from "@/lib/commission";
import { addDaysToKey, zonedToUtc } from "@/lib/time";

/** What team members earn from their visits (Team). The rules are in src/lib/commission.ts. */

export type SavedTerms = DatedTerms & { createdAt: Date };

/** Everyone's rates, newest first. */
export async function ratesOf(businessId: string): Promise<Map<string, SavedTerms[]>> {
  const rows = await db.select().from(commissions).where(eq(commissions.businessId, businessId)).orderBy(desc(commissions.fromDay));
  const map = new Map<string, SavedTerms[]>();
  for (const { staffId, fromDay, terms, createdAt } of rows) map.set(staffId, [...(map.get(staffId) ?? []), { fromDay, terms, createdAt }]);
  return map;
}

/** From this day on. Later rates, planned or set by mistake, make way. */
export async function saveTerms(businessId: string, staffId: string, { fromDay, terms }: DatedTerms) {
  await db.transaction(async (tx) => {
    // One change at a time for a person.
    const [person] = await tx.select({ id: staff.id }).from(staff).where(and(eq(staff.id, staffId), eq(staff.businessId, businessId))).for("update");
    if (!person) return;
    await tx.delete(commissions).where(and(eq(commissions.staffId, staffId), gte(commissions.fromDay, fromDay)));
    const [before] = await tx.select().from(commissions).where(eq(commissions.staffId, staffId)).orderBy(desc(commissions.fromDay)).limit(1);
    if (before ? sameTerms(before.terms, terms) : terms.rate.kind === "none" && !terms.services.length) return;
    await tx.insert(commissions).values({ businessId, staffId, fromDay, terms });
  });
}

const root = alias(bookings, "root");

export interface PersonReport {
  id: string;
  name: string;
  lines: CommissionLine[];
  share: number;
  commission: number;
}

/**
 * What each person earned from visits that took place between two days. No-shows and cancelled visits earn nothing.
 * With `only`, one person's part.
 */
export async function commissionReport(business: Business, { from, to }: { from: string; to: string }, only?: string, now = new Date()) {
  const [people, rates, rows] = await Promise.all([
    db.select({ id: staff.id, name: staff.name, active: staff.active }).from(staff)
      .where(and(eq(staff.businessId, business.id), only ? eq(staff.id, only) : undefined)).orderBy(asc(staff.sortOrder), asc(staff.name)),
    ratesOf(business.id),
    db
      .select({
        code: bookings.code, startAt: bookings.startAt, staffId: bookings.staffId, attendance: bookings.attendance,
        own: { totalMinor: bookings.totalMinor, packageSize: bookings.packageSize, discountedTotal: bookings.discountedTotal, amountDueMinor: bookings.amountDueMinor, tax: bookings.tax, paymentStatus: bookings.paymentStatus },
        root: { totalMinor: root.totalMinor, packageSize: root.packageSize, discountedTotal: root.discountedTotal, amountDueMinor: root.amountDueMinor, tax: root.tax, paymentStatus: root.paymentStatus },
        service: { id: services.id, name: services.name, priceMinor: services.priceMinor, taxFree: services.taxFree },
        client: clients.name,
        others: sql<string[]>`coalesce((select json_agg(h.staff_id) from booking_hosts h where h.booking_id = ${bookings.id}), '[]')`,
      })
      .from(bookings)
      .innerJoin(services, eq(services.id, bookings.serviceId))
      .innerJoin(clients, eq(clients.id, bookings.clientId))
      .leftJoin(root, eq(root.id, bookings.packageRootId))
      .where(and(
        eq(bookings.businessId, business.id),
        eq(bookings.status, "confirmed"),
        gte(bookings.startAt, zonedToUtc(from, 0, business.timezone)),
        lt(bookings.startAt, zonedToUtc(addDaysToKey(to, 1), 0, business.timezone)),
        lte(bookings.endAt, now),
        only ? or(eq(bookings.staffId, only), sql`exists (select 1 from booking_hosts h where h.booking_id = ${bookings.id} and h.staff_id = ${only})`) : undefined,
      ))
      .orderBy(asc(bookings.startAt), asc(bookings.code)),
  ]);
  /** Bookings that earn nobody anything, and why. */
  const leftOut = { noShows: 0, owing: 0, nobody: 0 };
  const visits: DoneVisit[] = [];
  for (const r of rows) {
    const { net, owing } = visitWorth(r.own, r.root, r.service, business);
    const who = [...new Set([r.staffId, ...r.others].filter((id): id is string => !!id))];
    if (r.attendance === "no_show") leftOut.noShows++;
    else if (!who.length) leftOut.nobody++;
    else if (owing && business.commission?.paidOnly) leftOut.owing++;
    else visits.push({ code: r.code, startAt: r.startAt, serviceId: r.service.id, service: r.service.name, client: r.client, people: who, net });
  }
  const lines = commissionLines(visits, rates, business.timezone);
  const list: PersonReport[] = people
    .filter((p) => p.active || lines.has(p.id))
    .map(({ id, name }) => {
      const own = lines.get(id) ?? [];
      return { id, name, lines: own, share: own.reduce((sum, l) => sum + l.share, 0), commission: own.reduce((sum, l) => sum + l.commission, 0) };
    });
  return { people: list, leftOut };
}

/** For the owner's export. */
export async function commissionRows(businessId: string) {
  const rows = await db.select({ person: staff.name, from: commissions.fromDay, terms: commissions.terms }).from(commissions)
    .innerJoin(staff, eq(staff.id, commissions.staffId)).where(eq(commissions.businessId, businessId)).orderBy(asc(staff.name), asc(commissions.fromDay));
  return rows;
}
