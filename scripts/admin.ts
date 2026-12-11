/**
 * Extra platform staff, from a machine with database access. Owners don't
 * need this: anyone in the ADMIN_EMAILS setting is an owner when signed in
 * with Google. Staff added here also have to sign in with Google to use /admin.
 *
 *   npm run admin -- grant --email teammate@example.com --role support
 *   npm run admin -- revoke --email teammate@example.com
 *   npm run admin -- list
 *
 * Every change is recorded in the activity history with actor "cli".
 */
import "dotenv/config";
import { and, eq, isNull } from "drizzle-orm";
import { createDb } from "../src/db/create";
import { activityEvents, platformStaff, staffRoleEnum, users, type StaffRole } from "../src/db/schema";
import { parseAdminEmails } from "../src/lib/staff-roles";
import { resolveDatabaseUrl } from "../src/db/url";

const args = process.argv.slice(2);
const command = args[0];
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

const url = resolveDatabaseUrl();
if (!url) fail("No database connection string (DATABASE_URL).");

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
  if (!user) fail("No CalBuz account with that email. Ask them to sign in with Google once first.");
  return user;
}

async function main() {
  switch (command) {
    case "grant": {
      const role = flag("role") as StaffRole | undefined;
      if (!role || !staffRoleEnum.enumValues.includes(role)) fail(`Give --role (${staffRoleEnum.enumValues.join(", ")}).`);
      const user = await findUser(flag("email"));
      await db
        .insert(platformStaff)
        .values({ userId: user.id, role })
        .onConflictDoUpdate({ target: platformStaff.userId, set: { role, revokedAt: null, grantedAt: new Date() } });
      await audit("staff.role_granted", user.id, { role });
      console.log(`✓ ${role} access granted. They open /admin and sign in with Google.`);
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
      await db.update(platformStaff).set({ revokedAt: new Date() }).where(eq(platformStaff.userId, user.id));
      await audit("staff.role_revoked", user.id, { role: row.role });
      console.log("✓ Access revoked. It applies from their next request.");
      if (parseAdminEmails(process.env.ADMIN_EMAILS).has(user.email)) {
        console.log("! This address is also in ADMIN_EMAILS, so it stays an owner. Remove it there too.");
      }
      break;
    }
    case "list": {
      const rows = await db
        .select({ email: users.email, role: platformStaff.role, revoked: platformStaff.revokedAt })
        .from(platformStaff)
        .innerJoin(users, eq(users.id, platformStaff.userId));
      const owners = parseAdminEmails(process.env.ADMIN_EMAILS);
      console.log(`ADMIN_EMAILS (owners when signed in with Google): ${owners.size ? [...owners].join(", ") : "none set here"}`);
      if (rows.length === 0) console.log("No granted staff.");
      for (const r of rows) console.log(`${r.revoked ? "revoked " : "active  "} ${r.role.padEnd(10)} ${r.email}`);
      break;
    }
    default:
      fail("Commands: grant, revoke, list. See the comment at the top of scripts/admin.ts.");
  }
}

main()
  .catch((err) => fail(err instanceof Error ? err.message : String(err)))
  .finally(() => sql.end());
