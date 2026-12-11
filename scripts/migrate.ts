/**
 * Runs the database migrations during `vercel-build`, using whichever
 * connection string resolveDatabaseUrl finds. Skips (without failing the
 * build) when there is no database yet.
 */
import "dotenv/config";
import { execFileSync } from "node:child_process";
import { resolveDatabaseUrl } from "../src/db/url";

const url = resolveDatabaseUrl();
if (!url) {
  console.warn("No database connection string found (DATABASE_URL, POSTGRES_URL, ...): skipping migrations.");
} else {
  execFileSync("npx", ["drizzle-kit", "migrate"], { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
}
