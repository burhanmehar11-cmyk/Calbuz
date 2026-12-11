import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * A short, safe-to-show code for why a database call failed: never the
 * connection string, host or query. Postgres errors carry an SQLSTATE
 * (42P01 = table missing, 42703 = column missing, 28P01 = wrong password);
 * network errors carry a Node code (ENOTFOUND, ECONNREFUSED, ...).
 */
export function dbErrorCode(err: unknown): string {
  for (let e = err, depth = 0; e && depth < 5; e = (e as { cause?: unknown }).cause, depth++) {
    if (e instanceof Error && e.message.includes("DATABASE_URL is not set")) return "no_database_url";
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string" && /^[A-Z0-9_]{2,30}$/i.test(code)) {
      const known: Record<string, string> = {
        "42P01": "tables_missing",
        "42703": "migration_missing",
        "28P01": "wrong_password",
        "3D000": "database_missing",
        ENOTFOUND: "host_not_found",
        ECONNREFUSED: "connection_refused",
        CONNECT_TIMEOUT: "connect_timeout",
      };
      return known[code] ?? `pg_${code}`.toLowerCase();
    }
  }
  return "unknown";
}

/** Can we reach the database, and does it have the latest tables? */
export async function checkDatabase(): Promise<{ ok: true } | { ok: false; code: string }> {
  try {
    // google_id comes from the newest migration, so this also proves migrations ran.
    await db.execute(sql`select "id", "google_id", "password_hash" from "users" limit 0`);
    return { ok: true };
  } catch (err) {
    console.error("Database check failed:", err instanceof Error ? err.message : err);
    return { ok: false, code: dbErrorCode(err) };
  }
}
