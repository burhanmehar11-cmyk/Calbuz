import "server-only";
import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { consoleSettings, signInIps } from "@/db/schema";
import { signInIp } from "@/lib/acquisition";

export async function networkSettings() {
  return (
    (await db.query.consoleSettings.findFirst({ where: eq(consoleSettings.id, 1) })) ?? {
      id: 1,
      retentionDays: 30,
      sharedThreshold: 2,
    }
  );
}
const cutoff = (days: number) => sql`now() - ${days} * interval '1 day'`;

export async function purgeSignIns() {
  const settings = await networkSettings();
  await db.delete(signInIps).where(lt(signInIps.lastSeen, cutoff(settings.retentionDays)));
}

export async function rememberSignIn(userId: string) {
  try {
    const ip = signInIp(
      await headers(),
      process.env.VERCEL === "1",
      process.env.VERCEL_ENV !== "production" && process.env.CALBUZ_TEST_IP === "1",
    );
    if (!ip) return;
    await db
      .insert(signInIps)
      .values({ userId, ip })
      .onConflictDoUpdate({ target: [signInIps.userId, signInIps.ip], set: { lastSeen: sql`now()` } });
  } catch {
    console.warn("Could not record sign-in network");
  }
}

export async function networkReport(page: number, userId?: string) {
  const { retentionDays, sharedThreshold } = await networkSettings();
  const recent = gte(signInIps.lastSeen, cutoff(retentionDays));
  const mine =
    userId &&
    db
      .select({ ip: signInIps.ip })
      .from(signInIps)
      .where(and(recent, eq(signInIps.userId, userId)));
  const groups = await db
    .select({
      ip: signInIps.ip,
      accounts: sql<number>`count(*)`.mapWith(Number),
      last: sql<string>`max(${signInIps.lastSeen})`,
    })
    .from(signInIps)
    .where(and(recent, mine ? inArray(signInIps.ip, mine) : undefined))
    .groupBy(signInIps.ip)
    .having(sql`count(*) >= ${userId ? 1 : sharedThreshold}`)
    .orderBy(desc(sql`max(${signInIps.lastSeen})`), signInIps.ip)
    .limit(21)
    .offset(page * 20);
  const rows = groups.slice(0, 20);
  const usersByIp = rows.length
    ? await db.execute<{ ip: string; id: string; email: string; last_seen: string }>(sql`
    select * from (select s.ip, u.id, u.email, s.last_seen,
      row_number() over (partition by s.ip order by s.last_seen desc, u.id) as n
      from sign_in_ips s join users u on u.id = s.user_id
      where s.last_seen >= ${cutoff(retentionDays)} and s.ip in (${sql.join(
        rows.map((r) => sql`${r.ip}`),
        sql`, `,
      )})) ranked
    where n <= 20 order by n`)
    : [];
  return {
    retentionDays,
    sharedThreshold,
    more: groups.length > 20,
    rows: rows.map((group) => ({ ...group, members: usersByIp.filter((m) => m.ip === group.ip) })),
  };
}
