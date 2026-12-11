import { describe, expect, it } from "vitest";
import { resolveDatabaseUrl } from "./url";

const PG = "postgresql://u:p@db.example.com/app?sslmode=require";

describe("resolveDatabaseUrl", () => {
  it("prefers DATABASE_URL", () => {
    expect(resolveDatabaseUrl({ DATABASE_URL: PG, POSTGRES_URL: "postgres://other" })).toBe(PG);
  });

  it("falls back to the names Vercel's integrations create", () => {
    expect(resolveDatabaseUrl({ POSTGRES_URL: PG })).toBe(PG);
    expect(resolveDatabaseUrl({ STORAGE_DATABASE_URL: PG, STORAGE_DATABASE_URL_UNPOOLED: "postgres://direct" })).toBe(PG);
    expect(resolveDatabaseUrl({ NEON_POSTGRES_URL: PG })).toBe(PG);
  });

  it("ignores blanks, quotes and non-Postgres values", () => {
    expect(resolveDatabaseUrl({ DATABASE_URL: "  ", POSTGRES_URL: `"${PG}"\n` })).toBe(PG);
    expect(resolveDatabaseUrl({ OTHER_DATABASE_URL: "mysql://x" })).toBeNull();
    expect(resolveDatabaseUrl({})).toBeNull();
  });
});
