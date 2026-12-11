/**
 * Platform staff management from a machine with database access.
 *
 *   npm run admin -- bootstrap --email you@example.com
 *       Makes the first platform owner. Refuses if an active owner exists.
 *       The account must exist and have signed in with Google (verified email).
 *   npm run admin -- grant --email teammate@example.com --role support
 *   npm run admin -- revoke --email teammate@example.com
 *   npm run admin -- list
 *
 * Add --local to allow a password (unverified) account, only against a
 * localhost database, for development and tests. Every change is recorded in
 * the activity history with actor "cli".
 */
import "dotenv/config";
import { and, eq, isNull } from "drizzle-orm";
import { createDb } from "../src/db/create";
import { activityEvents, platformStaff, sessions, staffRoleEnum, users, type StaffRole } from "../src/db/schema";
import { resolveDatabaseUrl } from "../src/db/url";

const args = process.argv.slice(2);
const command = args[0];
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const local = args.includes("--local");

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

const url = resolveDatabaseUrl();
if (!url) fail("No database connection string (DATABASE_URL).");
if (local && !/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) fail("--local only works against a localhost database.");

const { db, sql } = createDb(url, 1);
const environment = process.env.VERCEL_ENV || (process.env.NODE_ENV === "production" ? "production" : "development");

async function audit(key: string, targetUserId: string, metadata: Record<string, string>) {
  await db.insert(activityEvents).values({
    key,
    category: "staff",
    environment,
    actorType: "system",
    actorId: "cli",
    targetType: "user",
    targetId: targetUserId,
    channel: "cli",
    result: "ok",
    metadata,
  });
}

async function findUser(email: string | undefined) {
  if (!email) fail("Give --email.");
  const user = await db.query.users.findFirst({ where: eq(users.email, email.trim().toLowerCase()) });
  if (!user) fail("No CalBuz account with that email. Sign in once first.");
  if (!user.googleId && !local) fail("That account hasn't signed in with Google, so its email isn't verified. Sign in with Google once, then retry.");
  return user;
}

async function main() {
  switch (command) {
    case "bootstrap": {
      const user = await findUser(flag("email"));
      const owner = await db.query.platformStaff.findFirst({
        where: and(eq(platformStaff.role, "owner"), isNull(platformStaff.revokedAt)),
      });
      if (owner) fail("A platform owner already exists. Ask them to grant access instead.");
      await db.transaction(async (tx) => {
        await tx
          .insert(platformStaff)
          .values({ userId: user.id, role: "owner" })
          .onConflictDoUpdate({
            target: platformStaff.userId,
            set: { role: "owner", revokedAt: null, grantedAt: new Date(), grantedBy: null },
          });
      });
      await audit("staff.bootstrap", user.id, { role: "owner" });
      console.log("✓ Platform owner created. Open /admin, sign in and set up your authenticator app.");
      break;
    }
    case "grant": {
      const role = flag("role") as StaffRole | undefined;
      if (!role || !staffRoleEnum.enumValues.includes(role)) fail(`Give --role (${staffRoleEnum.enumValues.join(", ")}).`);
      const user = await findUser(flag("email"));
      await db
        .insert(platformStaff)
        .values({ userId: user.id, role })
        .onConflictDoUpdate({ target: platformStaff.userId, set: { role, revokedAt: null, grantedAt: new Date() } });
      await audit("staff.role_granted", user.id, { role });
      console.log(`✓ ${role} access granted. They set up MFA on first visit to /admin.`);
      break;
    }
    case "revoke": {
      const email = flag("email");
      if (!email) fail("Give --email.");
      const user = await db.query.users.findFirst({ where: eq(users.email, email.trim().toLowerCase()) });
      if (!user) fail("No such account.");
      const row = await db.query.platformStaff.findFirst({
        where: and(eq(platformStaff.userId, user.id), isNull(platformStaff.revokedAt)),
      });
      if (!row) fail("That account has no active staff access.");
      if (row.role === "owner") {
        const owners = await db.query.platformStaff.findMany({
          where: and(eq(platformStaff.role, "owner"), isNull(platformStaff.revokedAt)),
        });
        if (owners.length <= 1) fail("That is the last platform owner. Make another owner first.");
      }
      await db.transaction(async (tx) => {
        await tx.update(platformStaff).set({ revokedAt: new Date() }).where(eq(platformStaff.userId, user.id));
        // End their MFA-verified state at once; the role check already denies the next request.
        await tx.update(sessions).set({ staffVerifiedAt: null }).where(eq(sessions.userId, user.id));
      });
      await audit("staff.role_revoked", user.id, { role: row.role });
      console.log("✓ Access revoked. It applies from their next request.");
      break;
    }
    case "list": {
      const rows = await db
        .select({ email: users.email, role: platformStaff.role, mfa: platformStaff.totpEnrolledAt, revoked: platformStaff.revokedAt })
        .from(platformStaff)
        .innerJoin(users, eq(users.id, platformStaff.userId));
      if (rows.length === 0) console.log("No staff yet.");
      for (const r of rows) {
        console.log(`${r.revoked ? "revoked " : "active  "} ${r.role.padEnd(10)} mfa:${r.mfa ? "yes" : "no "} ${r.email}`);
      }
      break;
    }
    default:
      fail("Commands: bootstrap, grant, revoke, list. See the comment at the top of scripts/admin.ts.");
  }
}

main()
  .catch((err) => fail(err instanceof Error ? err.message : String(err)))
  .finally(() => sql.end());
