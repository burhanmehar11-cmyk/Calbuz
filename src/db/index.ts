import "server-only";
import { createDb, type Db } from "./create";
import { resolveDatabaseUrl } from "./url";

const globalForDb = globalThis as unknown as { calbuzDb?: Db };

function getDb(): Db {
  if (globalForDb.calbuzDb) return globalForDb.calbuzDb;
  const url = resolveDatabaseUrl();
  if (!url) {
    throw new Error("DATABASE_URL is not set. Add it to .env locally, or to your host's environment variables.");
  }
  // One pool per server process (and across hot reloads in development).
  globalForDb.calbuzDb = createDb(url).db;
  return globalForDb.calbuzDb;
}

/**
 * Connects on first use, not on import, so `next build` can load routes
 * without a database and a missing DATABASE_URL fails at request time.
 */
export const db: Db = new Proxy({} as Db, {
  get(_target, prop) {
    const real = getDb();
    const value = Reflect.get(real, prop, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
});

export type { Db };
