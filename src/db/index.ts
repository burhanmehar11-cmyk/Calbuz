import "server-only";
import { createDb, type Db } from "./create";

const globalForDb = globalThis as unknown as { calbuzDb?: Db };

function init(): Db {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
  return createDb(url).db;
}

// Reuse one pool across hot reloads in development.
export const db: Db = globalForDb.calbuzDb ?? init();
if (process.env.NODE_ENV !== "production") globalForDb.calbuzDb = db;

export type { Db };
