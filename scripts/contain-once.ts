// Temporary production release step. No HTTP endpoint or customer identifiers in source.
import { and, eq, sql } from "drizzle-orm";
import { createDb } from "../src/db/create";
import { resolveDatabaseUrl } from "../src/db/url";
import { businesses, users, activityEvents, sessions } from "../src/db/schema";
import { changeSuspension } from "../src/server/admin/suspension";
import { sha256 } from "../src/lib/password";

async function run() {
  if (process.env.VERCEL_ENV !== "production") return;
  const url = resolveDatabaseUrl();
  if (!url) throw Error();
  const conn = createDb(url, 1);
  try {
    await conn.db.transaction(async tx => {
      const [target] = await tx.select({ b: businesses, email: users.email, google: users.googleId })
        .from(businesses).innerJoin(users, eq(users.id, businesses.ownerId))
        .where(sql`encode(sha256(convert_to(${businesses.id}::text, 'UTF8')), 'hex') = ${"c102d4457620119e284e7af72f3a2cb2cb952b47f04565051c3d242a235c7f3a"}`);
      if (!target || !target.google) throw Error();
      const { b, email } = target;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${b.id}))`);
      const [locked] = await tx.select({ slug: businesses.slug, name: businesses.name, owner: users.email, suspended: businesses.suspendedAt })
        .from(businesses).innerJoin(users, eq(users.id, businesses.ownerId)).where(eq(businesses.id, b.id)).for("update");
      if (locked.owner !== email || sha256([email.toLowerCase(), locked.slug, locked.name].join("|")) !== "0c23f06c19a6ac7086770b609ffe092ab1af8e3a26220f63abaab9dab041dec5") throw Error();
      const [past] = await tx.select({ id: activityEvents.id }).from(activityEvents)
        .where(and(eq(activityEvents.businessId, b.id), eq(activityEvents.key, "workspace.suspended"))).limit(1);
      if (!locked.suspended && !past) {
        const result = await changeSuspension(tx, { id: b.id, slug: b.slug, suspend: true, staffId: null,
          reason: "Owner-authorized review of apparent document notification and third-party branding." });
        if (!result.ok) throw Error();
      }
      const [state] = await tx.select().from(businesses).where(eq(businesses.id, b.id));
      const loggedIn = await tx.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, b.ownerId)).limit(1);
      if (!state.suspendedAt || loggedIn.length || (state.trialEndsAt && state.trialEndsAt > new Date())) throw Error();
    });
  } finally { await conn.sql.end(); }
}
run().catch(() => { console.error("Workspace containment verification failed."); process.exitCode = 1; });
