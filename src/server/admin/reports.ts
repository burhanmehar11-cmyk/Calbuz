import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { rangeDays, type ReportRange } from "@/lib/admin-range";

export async function reportData(range: ReportRange) {
  const start = range.from.toISOString(),
    end = range.to.toISOString();
  const [activity, sources] = await Promise.all([
    db.execute<{ day: string; signups: number; trials: number; bookings: number; cancelled: number }>(sql`
      with daily as (
        select created_at as at_time, 'account' as metric from users
          where created_at >= ${start} and created_at < ${end}
        union all
        select occurred_at, 'trial' from activity_events where key='billing.trial_started' and result='ok'
          and occurred_at >= ${start} and occurred_at < ${end}
        union all
        select created_at, case when status='cancelled' then 'cancelled' else 'booking' end from bookings
          where created_at >= ${start} and created_at < ${end} and status <> 'pending_approval'
      )
      select to_char(at_time at time zone 'UTC','YYYY-MM-DD') AS "day",
        (count(*) filter (where metric='account'))::int signups,
        (count(*) filter (where metric='trial'))::int trials,
        (count(*) filter (where metric in ('booking','cancelled')))::int bookings,
        (count(*) filter (where metric='cancelled'))::int cancelled
      from daily group by 1`),
    db.execute<{ source: string; accounts: number; setup: number; booked: number }>(sql`
      select coalesce(u.signup_source,'Unknown') as source, count(*)::int as accounts,
        (count(*) filter (where exists (select 1 from businesses w where w.owner_id=u.id)))::int as setup,
        (count(*) filter (where exists (select 1 from businesses w join bookings b on w.id=b.business_id
          where w.owner_id=u.id and b.source='online' and b.status not in ('pending_approval','cancelled'))))::int as booked
      from users u where u.created_at >= ${start} and u.created_at < ${end}
      group by 1 order by accounts desc, source`),
  ]);
  const byDay = new Map(activity.map((row) => [row.day, row]));
  const days = rangeDays(range).map(
    (day) => byDay.get(day) ?? { day, signups: 0, trials: 0, bookings: 0, cancelled: 0 },
  );
  const totals = days.reduce(
    (sum, d) => ({
      signups: sum.signups + d.signups,
      trials: sum.trials + d.trials,
      bookings: sum.bookings + d.bookings,
      cancelled: sum.cancelled + d.cancelled,
    }),
    { signups: 0, trials: 0, bookings: 0, cancelled: 0 },
  );
  return { days, sources, totals };
}
