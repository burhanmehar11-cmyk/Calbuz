import "server-only";
import { and, count, desc, eq, gte, like, lt } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, bookings, businesses, messageJobs } from "@/db/schema";

/**
 * Platform-wide clinic queue numbers for the admin console. Counts, kinds,
 * reason codes and workspace names only: no patient names, numbers or
 * message text.
 */
export async function queueStats(now = new Date()) {
  const dayAgo = new Date(now.getTime() - 24 * 3_600_000);
  const overdueBefore = new Date(now.getTime() - 5 * 60_000);
  const [clinics, events, completed, jobs, overdue, failures] = await Promise.all([
    db.select({ n: count() }).from(businesses).where(eq(businesses.clinicQueueEnabled, true)),
    db
      .select({ key: activityEvents.key, n: count() })
      .from(activityEvents)
      .where(and(like(activityEvents.key, "queue.%"), gte(activityEvents.occurredAt, dayAgo)))
      .groupBy(activityEvents.key),
    db.select({ n: count() }).from(bookings).where(gte(bookings.queueCompletedAt, dayAgo)),
    db
      .select({ kind: messageJobs.kind, status: messageJobs.status, n: count() })
      .from(messageJobs)
      .where(gte(messageJobs.updatedAt, dayAgo))
      .groupBy(messageJobs.kind, messageJobs.status),
    db
      .select({ n: count() })
      .from(messageJobs)
      .where(and(eq(messageJobs.status, "pending"), lt(messageJobs.dueAt, overdueBefore))),
    db
      .select({
        id: messageJobs.id,
        kind: messageJobs.kind,
        reason: messageJobs.reason,
        attempts: messageJobs.attempts,
        at: messageJobs.updatedAt,
        bookingId: messageJobs.bookingId,
        workspace: businesses.name,
        workspaceId: businesses.id,
      })
      .from(messageJobs)
      .innerJoin(businesses, eq(businesses.id, messageJobs.businessId))
      .where(eq(messageJobs.status, "failed"))
      .orderBy(desc(messageJobs.updatedAt))
      .limit(25),
  ]);
  // Pending is shown whatever its age; the rest for the last 24 hours.
  const pending = await db
    .select({ kind: messageJobs.kind, n: count() })
    .from(messageJobs)
    .where(eq(messageJobs.status, "pending"))
    .groupBy(messageJobs.kind);
  const ev = (key: string) => events.find((e) => e.key === key)?.n ?? 0;
  const job = (kind: string, status: string) => jobs.find((j) => j.kind === kind && j.status === status)?.n ?? 0;
  return {
    clinics: clinics[0]?.n ?? 0,
    tickets: ev("queue.ticket_issued"),
    called: ev("queue.called"),
    noShows: ev("queue.no_show"),
    delays: ev("queue.delay_added"),
    completed: completed[0]?.n ?? 0,
    pending: Object.fromEntries(pending.map((p) => [p.kind, p.n])) as Record<string, number>,
    overdue: overdue[0]?.n ?? 0,
    job,
    failures,
  };
}
