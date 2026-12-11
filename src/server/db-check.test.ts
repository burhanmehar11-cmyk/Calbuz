import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));
const { dbErrorCode } = await import("./db-check");

const withCode = (code: string) => Object.assign(new Error("boom"), { code });

describe("dbErrorCode", () => {
  it("names a missing DATABASE_URL", () => {
    expect(dbErrorCode(new Error("DATABASE_URL is not set. Add it to .env"))).toBe("no_database_url");
  });

  it("explains common Postgres and network failures, including wrapped ones", () => {
    expect(dbErrorCode(withCode("42P01"))).toBe("tables_missing");
    expect(dbErrorCode(new Error("Failed query", { cause: withCode("42703") }))).toBe("migration_missing");
    expect(dbErrorCode(withCode("ENOTFOUND"))).toBe("host_not_found");
    expect(dbErrorCode(withCode("23505"))).toBe("pg_23505");
  });

  it("never echoes odd text back", () => {
    expect(dbErrorCode(withCode("<script>"))).toBe("unknown");
    expect(dbErrorCode("nope")).toBe("unknown");
  });
});
