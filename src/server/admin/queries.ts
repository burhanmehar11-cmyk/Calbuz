import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lt, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  activityEvents,
  bookings,
  businesses,
  clients,
  platformStaff,
  services,
  staff,
  supportNotes,
  users,
  weeklyHours,
} from "@/db/schema";
import type { ReportRange } from "@/lib/admin-range";

// Outer-row references for correlated subqueries. Drizzle prints a column in a
// select field without its table name, which inside a subquery would bind to
// the inner table; these are always qualified.
const OUTER_BUSINESS_ID = sql.raw('"businesses"."id"');
const OUTER_BUSINESS_OWNER = sql.raw('"businesses"."owner_id"');
const OUTER_USER_ID = sql.raw('"users"."id"');

/**
 * Read models for the admin console. Every function here is called only after
 * requireStaff(...) has passed for the matching permission. Nothing returns
 * passwords, tokens, booking answers, notes or client contact details.
 */

export const PAGE_SIZE = 25;

/* ---------- Cursors: (time, id) pairs, newest first ---------- */

export function encodeCursor(time: Date, id: string): string {
  return Buffer.from(`${time.toISOString()}|${id}`).toString("base64url");
}

export function decodeCursor(cursor: unknown): { time: Date; id: string } | null {
  if (typeof cursor !== "string" || cursor.length > 200) return null;
  const [iso, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  const time = new Date(iso);
  if (!id || !/^[0-9a-f-]{36}$/.test(id) || Number.isNaN(time.getTime())) return null;
  return { time, id };
}

/* ---------- Scope helpers ---------- */

/** Workspaces owned by active CalBuz staff: excluded from customer metrics unless asked. */
export async function staffBusinessIds(): Promise<string[]> {
  const rows = await db
    .select({ id: businesses.id })
    .from(businesses)
    .innerJoin(platformStaff, and(eq(platformStaff.userId, businesses.ownerId), isNull(platformStaff.revokedAt)));
  return rows.map((r) => r.id);
}

const notIn = (column: typeof businesses.id | typeof bookings.businessId, ids: string[]) =>
  ids.length ? sql`${column} not in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})` : undefined;

/* ---------- Overview ---------- */

export async function overviewNumbers(range: ReportRange, includeStaff: boolean) {
  const excluded = includeStaff ? [] : await staffBusinessIds();
  const wsIn = (from: Date, to: Date) =>
    db
      .select({ n: count() })
      .from(businesses)
      .where(and(gte(businesses.createdAt, from), lt(businesses.createdAt, to), notIn(businesses.id, excluded)));
  // "Bookings created": made in the period and not a request still awaiting approval.
  const bkIn = (from: Date, to: Date) =>
    db
      .select({
        n: count(),
        cancelled: sql<number>`count(*) filter (where ${bookings.status} = 'cancelled')`.mapWith(Number),
      })
      .from(bookings)
      .where(
        and(
          gte(bookings.createdAt, from),
          lt(bookings.createdAt, to),
          ne(bookings.status, "pending_approval"),
          notIn(bookings.businessId, excluded),
        ),
      );
  const [[ws], [wsPrev], [bk], [bkPrev], perDay, [planRows]] = await Promise.all([
    wsIn(range.from, range.to),
    wsIn(range.prevFrom, range.prevTo),
    bkIn(range.from, range.to),
    bkIn(range.prevFrom, range.prevTo),
    db
      .select({
        day: sql<string>`to_char(${bookings.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`,
        n: count(),
      })
      .from(bookings)
      .where(
        and(
          gte(bookings.createdAt, range.from),
          lt(bookings.createdAt, range.to),
          ne(bookings.status, "pending_approval"),
          notIn(bookings.businessId, excluded),
        ),
      )
      .groupBy(sql`1`),
    db
      .select({
        activeTrials: sql<number>`count(*) filter (where ${activeTrial})`.mapWith(Number),
        subscribers: sql<number>`count(*) filter (where ${businesses.paddleSubscriptionId} is not null and ${businesses.subscriptionStatus} = 'active')`.mapWith(Number),
      })
      .from(businesses)
      .where(notIn(businesses.id, excluded)),
  ]);
  return {
    newWorkspaces: ws.n,
    newWorkspacesPrev: wsPrev.n,
    bookingsCreated: bk.n,
    bookingsCancelled: bk.cancelled,
    bookingsCreatedPrev: bkPrev.n,
    perDay: new Map(perDay.map((r) => [r.day, r.n])),
    activeTrials: planRows.activeTrials,
    subscribers: planRows.subscribers,
    excludedWorkspaces: excluded.length,
  };
}

/** Onboarding milestones for workspaces created in the range (a signup cohort). */
export async function growthFunnel(range: ReportRange, includeStaff: boolean) {
  const excluded = includeStaff ? [] : await staffBusinessIds();
  const [[signups], [row]] = await Promise.all([
    db.select({ n: count() }).from(users).where(and(gte(users.createdAt, range.from), lt(users.createdAt, range.to))),
    db
      .select({
        workspaces: count(),
        withHours: sql<number>`count(*) filter (where exists (select 1 from ${weeklyHours} w where w.business_id = ${OUTER_BUSINESS_ID}))`.mapWith(Number),
        withService: sql<number>`count(*) filter (where exists (select 1 from ${services} s where s.business_id = ${OUTER_BUSINESS_ID} and s.active))`.mapWith(Number),
        withOnlineBooking: sql<number>`count(*) filter (where exists (select 1 from ${bookings} b where b.business_id = ${OUTER_BUSINESS_ID} and b.source = 'online'))`.mapWith(Number),
      })
      .from(businesses)
      .where(and(gte(businesses.createdAt, range.from), lt(businesses.createdAt, range.to), notIn(businesses.id, excluded))),
  ]);
  return { signups: signups.n, ...row };
}

/** The "needs attention" queue. Every count links to the rows behind it. */
export async function attentionQueue(now = new Date()) {
  const tenMinAgo = new Date(now.getTime() - 10 * 60_000);
  const dayAgo = new Date(now.getTime() - 24 * 3_600_000);
  const in24h = new Date(now.getTime() + 24 * 3_600_000);
  const [[unsent], [overdue], [waiting], [noService]] = await Promise.all([
    db
      .select({ n: count() })
      .from(bookings)
      .where(and(isNull(bookings.confirmationEmailAt), eq(bookings.source, "online"), gte(bookings.startAt, now), lt(bookings.createdAt, tenMinAgo))),
    // Should have had a reminder by now: inside 24 h, booked > 1 h earlier, reminder window started > 10 min ago.
    db
      .select({ n: count() })
      .from(bookings)
      .innerJoin(clients, eq(clients.id, bookings.clientId))
      .where(
        and(
          eq(bookings.status, "confirmed"),
          isNull(bookings.reminderEmailAt),
          sql`${clients.email} is not null`,
          gte(bookings.startAt, now),
          lt(bookings.startAt, new Date(in24h.getTime() - 10 * 60_000)),
          lt(bookings.createdAt, new Date(now.getTime() - 70 * 60_000)),
        ),
      ),
    db.select({ n: count() }).from(bookings).where(and(eq(bookings.status, "pending_approval"), lt(bookings.createdAt, dayAgo), gte(bookings.startAt, now))),
    db
      .select({ n: count() })
      .from(businesses)
      .where(and(lt(businesses.createdAt, dayAgo), sql`not exists (select 1 from ${services} s where s.business_id = ${OUTER_BUSINESS_ID} and s.active)`)),
  ]);
  return [
    { id: "unsent_confirmations", label: "Confirmation emails not sent", count: unsent.n, severity: "warning" as const, href: "/admin/bookings?issue=unsent_confirmation", next: "Check email settings, then the reminder job" },
    { id: "overdue_reminders", label: "Reminders overdue", count: overdue.n, severity: "warning" as const, href: "/admin/bookings?issue=overdue_reminder", next: "Check the reminder job is scheduled" },
    { id: "stale_requests", label: "Requests waiting over 24 h", count: waiting.n, severity: "info" as const, href: "/admin/bookings?issue=stale_request", next: "Hosts haven't approved or declined" },
    { id: "no_service", label: "Workspaces with no live service", count: noService.n, severity: "info" as const, href: "/admin/customers?filter=no_service", next: "Unfinished onboarding" },
  ];
}

/* ---------- Activity ---------- */

export interface EventFilters {
  category?: string | null;
  categories?: string[];
  businessId?: string | null;
  targetType?: string;
  targetId?: string;
  q?: string;
  result?: string | null;
  from?: Date;
  to?: Date;
  cursor?: { time: Date; id: string } | null;
  limit?: number;
}

/**
 * Routine job heartbeats that would bury real activity (the WhatsApp scheduler
 * and the reminder job run every few minutes). Still recorded for System health;
 * shown only when searched for.
 */
export const HIDDEN_EVENT_KEYS = ["job.messages.run", "job.reminders.run"];

export async function listEvents(f: EventFilters) {
  const limit = f.limit ?? PAGE_SIZE;
  const where: (SQL | undefined)[] = [
    f.q ? undefined : notInArray(activityEvents.key, HIDDEN_EVENT_KEYS),
    f.category ? eq(activityEvents.category, f.category) : undefined,
    f.categories?.length ? inArray(activityEvents.category, f.categories) : undefined,
    f.businessId ? eq(activityEvents.businessId, f.businessId) : undefined,
    f.targetType ? eq(activityEvents.targetType, f.targetType) : undefined,
    f.targetId ? eq(activityEvents.targetId, f.targetId) : undefined,
    f.result ? eq(activityEvents.result, f.result) : undefined,
    f.from ? gte(activityEvents.occurredAt, f.from) : undefined,
    f.to ? lt(activityEvents.occurredAt, f.to) : undefined,
    f.q
      ? or(
          sql`${activityEvents.key} ilike ${`%${f.q}%`}`,
          eq(activityEvents.targetId, f.q),
          eq(activityEvents.traceId, f.q),
          eq(activityEvents.actorId, f.q),
          sql`${activityEvents.id}::text = ${f.q}`,
        )
      : undefined,
    f.cursor ? sql`(${activityEvents.occurredAt}, ${activityEvents.id}) < (${f.cursor.time.toISOString()}::timestamptz, ${f.cursor.id}::uuid)` : undefined,
  ];
  const rows = await db
    .select({
      event: activityEvents,
      businessName: businesses.name,
      actorName: users.name,
      actorEmail: users.email,
      signupSource: users.signupSource,
    })
    .from(activityEvents)
    .leftJoin(businesses, eq(businesses.id, activityEvents.businessId))
    .leftJoin(users, and(inArray(activityEvents.actorType, ["staff","user"]), sql`${users.id}::text = ${activityEvents.actorId}`))
    .where(and(...where))
    .orderBy(desc(activityEvents.occurredAt), desc(activityEvents.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    rows: page,
    next: rows.length > limit && last ? encodeCursor(last.event.occurredAt, last.event.id) : null,
  };
}

export type EventRow = Awaited<ReturnType<typeof listEvents>>["rows"][number];

export async function earliestEventAt(): Promise<Date | null> {
  const [row] = await db.select({ at: sql<Date | null>`min(${activityEvents.occurredAt})` }).from(activityEvents);
  return row?.at ? new Date(row.at) : null;
}

/* ---------- Customers ---------- */

const activeTrial = sql`(${businesses.plan} = 'free' and ${businesses.paddleSubscriptionId} is null and ${businesses.trialEndsAt} is not null and ${businesses.trialEndsAt} > now())`;

export async function accessCounts() {
  const [counts] = await db.select({
    free:sql<number>`count(*) filter (where ${businesses.plan} = 'free' and not ${activeTrial})`.mapWith(Number),
    trial:sql<number>`count(*) filter (where ${activeTrial})`.mapWith(Number),
    starter:sql<number>`count(*) filter (where ${businesses.plan} = 'starter')`.mapWith(Number),
    business:sql<number>`count(*) filter (where ${businesses.plan} = 'business')`.mapWith(Number),
  }).from(businesses);
  return counts;
}

export async function listWorkspaces(opts: { q?: string; filter?: string; cursor?: { time: Date; id: string } | null }) {
  const q = opts.q?.trim();
  const where: (SQL | undefined)[] = [
    q
      ? or(
          sql`${businesses.name} ilike ${`%${q}%`}`,
          sql`${businesses.slug} ilike ${`%${q}%`}`,
          sql`${businesses.id}::text = ${q}`,
          sql`${businesses.id}::text like ${`${q.toLowerCase()}%`}`,
        )
      : undefined,
    opts.filter === "no_service"
      ? sql`not exists (select 1 from ${services} s where s.business_id = ${OUTER_BUSINESS_ID} and s.active)`
      : undefined,
    opts.filter === "no_booking"
      ? sql`not exists (select 1 from ${bookings} b where b.business_id = ${OUTER_BUSINESS_ID} and b.source = 'online')`
      : undefined,
    opts.filter === "trial" ? activeTrial : opts.filter === "free" ? sql`${businesses.plan} = 'free' and not ${activeTrial}`
      : opts.filter === "starter" || opts.filter === "business" ? eq(businesses.plan,opts.filter) : undefined,
    opts.filter === "paid_plan_field" ? ne(businesses.plan, "free") : undefined,
    opts.filter === "tags" ? or(isNotNull(businesses.gaMeasurementId), isNotNull(businesses.metaPixelId)) : undefined,
    opts.cursor ? sql`(${businesses.createdAt}, ${businesses.id}) < (${opts.cursor.time.toISOString()}::timestamptz, ${opts.cursor.id}::uuid)` : undefined,
  ];
  const since = new Date(Date.now() - 30 * 86_400_000);
  const rows = await db
    .select({
      id: businesses.id,
      name: businesses.name,
      slug: businesses.slug,
      suspendedAt: businesses.suspendedAt,
      plan: businesses.plan,
      country: businesses.country,
      createdAt: businesses.createdAt,
      trialEndsAt: businesses.trialEndsAt,
      paddleSubscriptionId: businesses.paddleSubscriptionId,
      subscriptionStatus: businesses.subscriptionStatus,
      signupSource: users.signupSource,
      ownerEmail: users.email,
      ownerGoogle: sql<boolean>`${users.googleId} is not null`,
      services: sql<number>`(select count(*) from ${services} s where s.business_id = ${OUTER_BUSINESS_ID} and s.active)`.mapWith(Number),
      bookings30d: sql<number>`(select count(*) from ${bookings} b where b.business_id = ${OUTER_BUSINESS_ID} and b.created_at >= ${since.toISOString()}::timestamptz)`.mapWith(Number),
      lastBookingAt: sql<string | null>`(select max(b.created_at) from ${bookings} b where b.business_id = ${businesses.id})`,
      isStaff: sql<boolean>`exists (select 1 from ${platformStaff} ps where ps.user_id = ${OUTER_BUSINESS_OWNER} and ps.revoked_at is null)`,
    })
    .from(businesses)
    .innerJoin(users, eq(users.id, businesses.ownerId))
    .where(and(...where))
    .orderBy(desc(businesses.createdAt), desc(businesses.id))
    .limit(PAGE_SIZE + 1);
  const page = rows.slice(0, PAGE_SIZE);
  const last = page[page.length - 1];
  return { rows: page, next: rows.length > PAGE_SIZE && last ? encodeCursor(last.createdAt, last.id) : null };
}

export async function listUsers(opts: { q?: string; cursor?: { time: Date; id: string } | null }) {
  const q = opts.q?.trim();
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      signupSource: users.signupSource,
      google: sql<boolean>`${users.googleId} is not null`,
      createdAt: users.createdAt,
      workspaces: sql<number>`(select count(*) from ${businesses} b where b.owner_id = ${OUTER_USER_ID})`.mapWith(Number),
      staffRole: platformStaff.role,
      lastLoginAt: sql<string | null>`(select max(e.occurred_at) from ${activityEvents} e where e.key = 'account.login' and e.result = 'ok' and e.actor_id = ${users.id}::text)`,
    })
    .from(users)
    .leftJoin(platformStaff, and(eq(platformStaff.userId, users.id), isNull(platformStaff.revokedAt)))
    .where(
      and(
        q ? or(sql`${users.name} ilike ${`%${q}%`}`, sql`${users.id}::text = ${q}`, sql`${users.id}::text like ${`${q.toLowerCase()}%`}`) : undefined,
        opts.cursor ? sql`(${users.createdAt}, ${users.id}) < (${opts.cursor.time.toISOString()}::timestamptz, ${opts.cursor.id}::uuid)` : undefined,
      ),
    )
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(PAGE_SIZE + 1);
  const page = rows.slice(0, PAGE_SIZE);
  const last = page[page.length - 1];
  return { rows: page, next: rows.length > PAGE_SIZE && last ? encodeCursor(last.createdAt, last.id) : null };
}

/** Exact-match lookup by email, for a POSTed search (emails never go in URLs). */
export async function userIdByEmail(email: string): Promise<string | null> {
  const row = await db.query.users.findFirst({ where: eq(users.email, email.trim().toLowerCase()), columns: { id: true } });
  return row?.id ?? null;
}

export async function userDetail(id: string) {
  const user = await db.query.users.findFirst({ where: eq(users.id, id), columns: { passwordHash: false } });
  if (!user) return null;
  const [owned, staffRow] = await Promise.all([
    db.select({ id: businesses.id, name: businesses.name, slug: businesses.slug, createdAt: businesses.createdAt }).from(businesses).where(eq(businesses.ownerId, id)).orderBy(asc(businesses.createdAt)),
    db.query.platformStaff.findFirst({ where: and(eq(platformStaff.userId, id), isNull(platformStaff.revokedAt)) }),
  ]);
  return { user, owned, staffRole: staffRow?.role ?? null };
}

export async function workspaceDetail(id: string) {
  const business = await db.query.businesses.findFirst({ where: eq(businesses.id, id) });
  if (!business) return null;
  const [owner, people, svc, statusCounts, firsts, hoursCount, notes] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.id, business.ownerId), columns: { id: true, name: true, email: true, googleId: true, signupSource: true, createdAt: true } }),
    db.select({ id: staff.id, name: staff.name, active: staff.active }).from(staff).where(eq(staff.businessId, id)).orderBy(asc(staff.sortOrder)),
    db
      .select({
        id: services.id,
        name: services.name,
        slug: services.slug,
        kind: services.kind,
        durationMinutes: services.durationMinutes,
        active: services.active,
        requiresApproval: services.requiresApproval,
        createdAt: services.createdAt,
      })
      .from(services)
      .where(eq(services.businessId, id))
      .orderBy(asc(services.sortOrder)),
    db
      .select({ status: bookings.status, n: count() })
      .from(bookings)
      .where(eq(bookings.businessId, id))
      .groupBy(bookings.status),
    db
      .select({
        firstBookingAt: sql<string | null>`min(${bookings.createdAt})`,
        firstOnlineAt: sql<string | null>`min(${bookings.createdAt}) filter (where ${bookings.source} = 'online')`,
        lastBookingAt: sql<string | null>`max(${bookings.createdAt})`,
        last7d: sql<number>`count(*) filter (where ${bookings.createdAt} >= now() - interval '7 days')`.mapWith(Number),
        thisMonth: sql<number>`count(*) filter (where ${bookings.createdAt} >= date_trunc('month', now()))`.mapWith(Number),
        hostPaid: sql<number>`coalesce(sum(${bookings.amountPaidMinor}), 0)`.mapWith(Number),
      })
      .from(bookings)
      .where(eq(bookings.businessId, id)),
    db.select({ n: count() }).from(weeklyHours).where(eq(weeklyHours.businessId, id)),
    db
      .select({ id: supportNotes.id, body: supportNotes.body, createdAt: supportNotes.createdAt, author: users.name })
      .from(supportNotes)
      .leftJoin(users, eq(users.id, supportNotes.authorId))
      .where(eq(supportNotes.businessId, id))
      .orderBy(desc(supportNotes.createdAt))
      .limit(50),
  ]);
  return {
    business,
    owner,
    people,
    services: svc,
    statusCounts: Object.fromEntries(statusCounts.map((r) => [r.status, r.n])) as Partial<Record<string, number>>,
    firsts: firsts[0],
    hasHours: hoursCount[0].n > 0,
    notes,
  };
}

/* ---------- Bookings ---------- */

export interface BookingFilters {
  status?: string | null;
  source?: string | null;
  issue?: string | null;
  businessId?: string | null;
  basis: "created" | "start";
  from?: Date;
  to?: Date;
  code?: number | null;
  cursor?: { time: Date; id: string } | null;
}

export async function listBookings(f: BookingFilters, now = new Date()) {
  const timeCol = f.basis === "start" ? bookings.startAt : bookings.createdAt;
  const issue: SQL | undefined =
    f.issue === "unsent_confirmation"
      ? and(isNull(bookings.confirmationEmailAt), eq(bookings.source, "online"), gte(bookings.startAt, now), lt(bookings.createdAt, new Date(now.getTime() - 10 * 60_000)))
      : f.issue === "overdue_reminder"
        ? and(
            eq(bookings.status, "confirmed"),
            isNull(bookings.reminderEmailAt),
            sql`${clients.email} is not null`,
            gte(bookings.startAt, now),
            lt(bookings.startAt, new Date(now.getTime() + 24 * 3_600_000 - 10 * 60_000)),
            lt(bookings.createdAt, new Date(now.getTime() - 70 * 60_000)),
          )
        : f.issue === "stale_request"
          ? and(eq(bookings.status, "pending_approval"), lt(bookings.createdAt, new Date(now.getTime() - 24 * 3_600_000)), gte(bookings.startAt, now))
          : undefined;
  const rows = await db
    .select({
      id: bookings.id,
      code: bookings.code,
      businessId: bookings.businessId,
      businessName: businesses.name,
      timezone: businesses.timezone,
      serviceName: services.name,
      startAt: bookings.startAt,
      endAt: bookings.endAt,
      createdAt: bookings.createdAt,
      status: bookings.status,
      source: bookings.source,
      attendance: bookings.attendance,
      paymentStatus: bookings.paymentStatus,
      confirmationEmailAt: bookings.confirmationEmailAt,
      reminderEmailAt: bookings.reminderEmailAt,
      clientHasEmail: sql<boolean>`${clients.email} is not null`,
    })
    .from(bookings)
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .where(
      and(
        f.status ? eq(bookings.status, f.status as "confirmed") : undefined,
        f.source ? eq(bookings.source, f.source as "online") : undefined,
        f.businessId ? eq(bookings.businessId, f.businessId) : undefined,
        f.code != null ? eq(bookings.code, f.code) : undefined,
        f.from ? gte(timeCol, f.from) : undefined,
        f.to ? lt(timeCol, f.to) : undefined,
        issue,
        f.cursor ? sql`(${timeCol}, ${bookings.id}) < (${f.cursor.time.toISOString()}::timestamptz, ${f.cursor.id}::uuid)` : undefined,
      ),
    )
    .orderBy(desc(timeCol), desc(bookings.id))
    .limit(PAGE_SIZE + 1);
  const page = rows.slice(0, PAGE_SIZE);
  const last = page[page.length - 1];
  return {
    rows: page,
    next: rows.length > PAGE_SIZE && last ? encodeCursor(f.basis === "start" ? last.startAt : last.createdAt, last.id) : null,
  };
}

export async function bookingDetail(id: string) {
  const [row] = await db
    .select({
      booking: {
        id: bookings.id,
        code: bookings.code,
        businessId: bookings.businessId,
        serviceId: bookings.serviceId,
        staffId: bookings.staffId,
        clientId: bookings.clientId,
        startAt: bookings.startAt,
        endAt: bookings.endAt,
        status: bookings.status,
        attendance: bookings.attendance,
        source: bookings.source,
        paymentStatus: bookings.paymentStatus,
        amountDueMinor: bookings.amountDueMinor,
        amountPaidMinor: bookings.amountPaidMinor,
        giftMinor: bookings.giftMinor,
        inviteeTimezone: bookings.inviteeTimezone,
        reminderOpenedAt: bookings.reminderOpenedAt,
        reminderConsent: bookings.reminderConsent,
        whatsappOptIn: bookings.whatsappOptIn,
        confirmationEmailAt: bookings.confirmationEmailAt,
        reminderEmailAt: bookings.reminderEmailAt,
        clientConfirmedAt: bookings.clientConfirmedAt,
        createdAt: bookings.createdAt,
        cancelledAt: bookings.cancelledAt,
      },
      business: { id: businesses.id, name: businesses.name, slug: businesses.slug, timezone: businesses.timezone, currency: businesses.currency },
      service: { id: services.id, name: services.name, slug: services.slug, durationMinutes: services.durationMinutes, locationKind: services.locationKind, kind: services.kind, capacity: services.capacity },
      staffName: staff.name,
      clientHasEmail: sql<boolean>`${clients.email} is not null`,
      clientHasPhone: sql<boolean>`${clients.phone} is not null`,
    })
    .from(bookings)
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .leftJoin(staff, eq(staff.id, bookings.staffId))
    .where(eq(bookings.id, id))
    .limit(1);
  return row ?? null;
}

/* ---------- Billing (host payments only: no CalBuz billing provider yet) ---------- */

export async function hostPayments(range: ReportRange) {
  return db
    .select({
      currency: businesses.currency,
      bookings: count(),
      paidMinor: sql<number>`coalesce(sum(${bookings.amountPaidMinor}), 0)`.mapWith(Number),
      workspaces: sql<number>`count(distinct ${bookings.businessId})`.mapWith(Number),
    })
    .from(bookings)
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .where(and(gte(bookings.createdAt, range.from), lt(bookings.createdAt, range.to), sql`${bookings.amountPaidMinor} > 0`))
    .groupBy(businesses.currency)
    .orderBy(desc(sql`3`));
}

/** Paddle subscriptions by plan and status (as the webhooks last reported them). */
export async function subscriptionSummary() {
  return db
    .select({ plan: businesses.plan, status: businesses.subscriptionStatus, interval: businesses.billingInterval, n: count() })
    .from(businesses)
    .where(sql`${businesses.paddleSubscriptionId} is not null`)
    .groupBy(businesses.plan, businesses.subscriptionStatus, businesses.billingInterval)
    .orderBy(desc(count()));
}

export async function planFieldDistribution() {
  return db.select({ plan: businesses.plan, n: count() }).from(businesses).groupBy(businesses.plan);
}

/* ---------- Health ---------- */

export async function lastEvent(key: string) {
  const [row] = await db
    .select({ at: activityEvents.occurredAt, result: activityEvents.result, reason: activityEvents.reasonCode, metadata: activityEvents.metadata })
    .from(activityEvents)
    .where(eq(activityEvents.key, key))
    .orderBy(desc(activityEvents.occurredAt))
    .limit(1);
  return row ?? null;
}

export async function eventCounts(keys: string[], since: Date) {
  const rows = await db
    .select({ key: activityEvents.key, result: activityEvents.result, n: count() })
    .from(activityEvents)
    .where(and(inArray(activityEvents.key, keys), gte(activityEvents.occurredAt, since)))
    .groupBy(activityEvents.key, activityEvents.result);
  return rows;
}

/* ---------- Search ---------- */

/** Resolves a pasted id, slug, booking code ("4821" with a workspace) or trace to a page. */
export async function resolveSearch(q: string): Promise<string | null> {
  const v = q.trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) {
    const id = v.toLowerCase();
    if (await db.query.businesses.findFirst({ where: eq(businesses.id, id), columns: { id: true } })) return `/admin/customers/${id}`;
    if (await db.query.bookings.findFirst({ where: eq(bookings.id, id), columns: { id: true } })) return `/admin/bookings/${id}`;
    if (await db.query.users.findFirst({ where: eq(users.id, id), columns: { id: true } })) return `/admin/customers/users/${id}`;
    return `/admin/activity?q=${id}`;
  }
  if (/^(tr|bk)_[a-z0-9]{6,20}$/i.test(v)) return `/admin/activity?q=${encodeURIComponent(v)}`;
  if (/^[a-z0-9-]{2,48}$/.test(v)) {
    const b = await db.query.businesses.findFirst({ where: eq(businesses.slug, v), columns: { id: true } });
    if (b) return `/admin/customers/${b.id}`;
  }
  return null;
}
