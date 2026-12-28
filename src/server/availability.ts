import { enabledConnections, hasTeam, staffLimit } from "@/lib/access";
import "server-only";
import { and, asc, count, eq, gte, lt, ne } from "drizzle-orm";
import type { DbLike as Db } from "@/db/create";
import {
  bookingHosts,
  bookings,
  integrationConnections,
  dateOverrides,
  holidays,
  serviceStaff,
  services,
  staff,
  weeklyHours,
  type Business,
  type Service,
} from "@/db/schema";
import { weekStartKey, type AvailabilityInput, type ResourceInput } from "@/lib/availability";
import { addDaysToKey, zonedToUtc } from "@/lib/time";
import { externalBusy } from "./integrations/sync";
import { roomNeeds } from "./rooms";

/**
 * Hosts who can create automatic meeting links: an active, writable Google Calendar
 * for Meet, or Outlook calendar for Microsoft Teams.
 */
/** A collective service in effect: Team plan, 1:1. */
export const isCollective = (business: Business, service: Pick<Service, "collective" | "kind">) =>
  hasTeam(business) && service.collective && service.kind === "one_on_one";

export async function meetHosts(db: Db, business: Business, kind: "google_meet" | "teams" = "google_meet") {
  const provider = kind === "teams" ? "outlook_calendar" : "google_calendar";
  const connections = await db.query.integrationConnections.findMany({
    where: eq(integrationConnections.businessId, business.id),
    columns: { id: true, provider: true, createdAt: true, staffId: true, settings: true, status: true },
  });
  return new Set(enabledConnections(business, connections)
    .filter(c => c.provider === provider && c.status === "active" && c.settings.addEvents !== false)
    .map(c => c.staffId));
}

/** Active staff who can perform a service (empty list = business has no staff). */
export async function staffForService(db: Db, business: Business, serviceId: string) {
  if (!hasTeam(business)) return [];
  const businessId = business.id;
  const all = await db.query.staff.findMany({
    where: and(eq(staff.businessId, businessId), eq(staff.active, true)),
    orderBy: [asc(staff.sortOrder), asc(staff.name), asc(staff.id)], limit: staffLimit(business),
  });
  if (all.length === 0) return [];
  const links = await db.select().from(serviceStaff).where(eq(serviceStaff.serviceId, serviceId));
  if (links.length === 0) return all;
  const allowed = new Set(links.map((l) => l.staffId));
  return all.filter((s) => allowed.has(s.id));
}

/**
 * Loads everything the slot engine needs for one service over a date range.
 * Pass a transaction as `db` to read consistently while booking.
 */
export async function loadAvailabilityInput(
  db: Db,
  business: Business,
  service: Service,
  fromDate: string,
  days: number,
  now: Date,
  onlyStaffId?: string | null,
  /** Busy times from connected calendars block slots (online booking). The front desk can book over them. */
  opts: {
    calendarBusy?: boolean;
    /** A booking being moved: its own time doesn't block the new one. */
    exclude?: { id: string } | null;
    /** The length the client chose, when the service offers several. */
    durationMinutes?: number;
  } = {},
): Promise<AvailabilityInput> {
  const tz = business.timezone;
  const toDate = addDaysToKey(fromDate, days);
  // Pad a day each side for bookings and buffers that cross midnight.
  const rangeStart = zonedToUtc(addDaysToKey(fromDate, -1), 0, tz);
  const rangeEnd = zonedToUtc(addDaysToKey(toDate, 1), 0, tz);

  const allPeople = await staffForService(db, business, service.id);
  const weekFrom = zonedToUtc(weekStartKey(fromDate), 0, tz);
  const weekTo = zonedToUtc(addDaysToKey(weekStartKey(addDaysToKey(toDate, -1)), 7), 0, tz);
  const notCancelled = (q: ReturnType<typeof and>) =>
    and(q, ne(bookings.status, "cancelled"), opts.exclude ? ne(bookings.id, opts.exclude.id) : undefined);
  // Weekly limit: this service's bookings across every week shown.
  const serviceWeekStarts =
    service.maxPerWeek != null
      ? (
          await db
            .select({ start: bookings.startAt })
            .from(bookings)
            .where(notCancelled(and(eq(bookings.serviceId, service.id), gte(bookings.startAt, weekFrom), lt(bookings.startAt, weekTo))))
        ).map((r) => r.start)
      : undefined;
  // Balanced round robin: each person's bookings this week, when picking for one day.
  const weekLoad =
    hasTeam(business) && business.roundRobin && business.roundRobinMode === "balanced" && days <= 1
      ? Object.fromEntries(
          (
            await db
              .select({ staffId: bookings.staffId, n: count() })
              .from(bookings)
              .where(notCancelled(and(eq(bookings.businessId, business.id), gte(bookings.startAt, weekFrom), lt(bookings.startAt, weekTo))))
              .groupBy(bookings.staffId)
          ).map((r) => [r.staffId ?? "", r.n]),
        )
      : undefined;
  // A collective booking is with everyone, so a chosen person doesn't narrow it.
  const collective = isCollective(business, service) && allPeople.length > 1;
  const people = onlyStaffId && !collective ? allPeople.filter((p) => p.id === onlyStaffId) : allPeople;

  const [hours, overrides, closed, existing, busy, coHosted, needs] = await Promise.all([
    db.select().from(weeklyHours).where(eq(weeklyHours.businessId, business.id)),
    db
      .select()
      .from(dateOverrides)
      .where(
        and(
          eq(dateOverrides.businessId, business.id),
          gte(dateOverrides.date, addDaysToKey(fromDate, -1)),
          lt(dateOverrides.date, addDaysToKey(toDate, 1)),
        ),
      ),
    db
      .select({ date: holidays.date })
      .from(holidays)
      .where(
        and(
          eq(holidays.businessId, business.id),
          eq(holidays.closed, true),
          gte(holidays.date, fromDate),
          lt(holidays.date, toDate),
        ),
      ),
    db
      .select({
        staffId: bookings.staffId,
        serviceId: bookings.serviceId,
        start: bookings.startAt,
        end: bookings.endAt,
        bufferBeforeMinutes: services.bufferBeforeMinutes,
        bufferAfterMinutes: services.bufferAfterMinutes,
      })
      .from(bookings)
      .innerJoin(services, eq(services.id, bookings.serviceId))
      .where(
        and(
          eq(bookings.businessId, business.id),
          ne(bookings.status, "cancelled"),
          opts.exclude ? ne(bookings.id, opts.exclude.id) : undefined,
          lt(bookings.startAt, rangeEnd),
          gte(bookings.endAt, rangeStart),
        ),
      ),
    opts.calendarBusy === false ? Promise.resolve([]) : externalBusy(business, rangeStart, rangeEnd),
    // Co-hosts of collective bookings are busy too. Counted apart from the service's own bookings.
    hasTeam(business)
      ? db
          .select({
            staffId: bookingHosts.staffId,
            start: bookings.startAt,
            end: bookings.endAt,
            bufferBeforeMinutes: services.bufferBeforeMinutes,
            bufferAfterMinutes: services.bufferAfterMinutes,
          })
          .from(bookingHosts)
          .innerJoin(bookings, eq(bookings.id, bookingHosts.bookingId))
          .innerJoin(services, eq(services.id, bookings.serviceId))
          .where(
            and(
              eq(bookings.businessId, business.id),
              ne(bookings.status, "cancelled"),
              opts.exclude ? ne(bookings.id, opts.exclude.id) : undefined,
              lt(bookings.startAt, rangeEnd),
              gte(bookings.endAt, rangeStart),
            ),
          )
      : Promise.resolve([]),
    hasTeam(business) ? roomNeeds(db, service.id) : Promise.resolve([]),
  ]);
  // Everyone in a class, or in a meeting from a poll, is in the same room.
  const visits = needs.length ? [...new Map(existing.map((b) => [`${b.serviceId} ${b.staffId} ${b.start.getTime()}`, b])).values()] : [];

  let resources: ResourceInput[] =
    allPeople.length === 0
      ? onlyStaffId
        ? []
        : [{ id: null }]
      : people.map((p) => ({
          id: p.id,
          hours: hours.filter((h) => h.staffId === p.id),
          overrides: overrides.filter((o) => o.staffId === p.id),
          maxPerDay: p.maxPerDay,
          priority: p.priority,
        }));

  if ((service.locationKind === "google_meet" || service.locationKind === "teams") && !service.locationDetail) {
    const hosts = await meetHosts(db, business, service.locationKind);
    if (!hosts.has(null)) {
      resources = resources.filter(resource => hosts.has(resource.id));
    }
  }

  return {
    business: {
      timezone: tz,
      minNoticeMinutes: service.minNoticeMinutes ?? business.minNoticeMinutes,
      bookingWindowDays: service.bookingWindowDays ?? business.bookingWindowDays,
      slotIncrementMinutes: business.slotIncrementMinutes,
      fridayBreak: business.fridayBreakEnabled
        ? { startMinute: business.fridayBreakStart, endMinute: business.fridayBreakEnd }
        : null,
    },
    service: {
      id: service.id,
      durationMinutes: opts.durationMinutes ?? service.durationMinutes,
      bufferBeforeMinutes: service.bufferBeforeMinutes,
      bufferAfterMinutes: service.bufferAfterMinutes,
      capacity: service.kind === "group" ? service.capacity : 1,
      maxPerDay: service.maxPerDay,
      maxPerWeek: service.maxPerWeek,
    },
    serviceWeekStarts,
    weekLoad,
    businessHours: hours.filter((h) => h.staffId === null),
    businessOverrides: overrides.filter((o) => o.staffId === null),
    closedDates: closed.map((c) => c.date),
    resources,
    bookings: hasTeam(business)
      ? [...existing, ...coHosted.map((b) => ({ ...b, serviceId: "__co_host__" }))]
      : existing.map((b) => ({ ...b, staffId: null })),
    rooms: needs.map(({ name, quantity, needed, takes }) => ({
      name,
      quantity,
      needed,
      uses: visits.flatMap((b) => {
        const uses = takes.get(b.serviceId);
        return uses ? [{ start: new Date(b.start.getTime() - b.bufferBeforeMinutes * 60_000), end: new Date(b.end.getTime() + b.bufferAfterMinutes * 60_000), needed: uses }] : [];
      }),
    })),
    collective,
    busy: hasTeam(business) ? busy : busy.filter((b) => !b.staffId),
    now,
    fromDate,
    days,
  };
}

/** Bookings for a business between two instants, for owner views. */
export function bookingsBetweenWhere(businessId: string, from: Date, to: Date) {
  return and(eq(bookings.businessId, businessId), gte(bookings.startAt, from), lt(bookings.startAt, to));
}

