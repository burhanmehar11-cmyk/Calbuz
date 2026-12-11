import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));

const { sanitizeMetadata, newTraceId } = await import("./activity");

describe("sanitizeMetadata", () => {
  it("keeps safe primitive fields", () => {
    expect(sanitizeMetadata({ status: "confirmed", count: 3, paid: true, none: null })).toEqual({ status: "confirmed", count: 3, paid: true, none: null });
  });
  it("drops personal and secret fields", () => {
    const out = sanitizeMetadata({
      client_email: "a@b.co",
      phone: "123",
      full_name: "Sara",
      password: "x",
      token: "t",
      answers: "a",
      note: "n",
      reset_link: "https://",
      status: "ok",
    });
    expect(out).toEqual({ status: "ok" });
  });
  it("drops objects, odd keys and extra fields, and trims long strings", () => {
    const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, i]));
    expect(Object.keys(sanitizeMetadata(many))).toHaveLength(20);
    expect(sanitizeMetadata({ nested: { a: 1 }, "Bad-Key": 1, list: [1] })).toEqual({});
    expect((sanitizeMetadata({ reason: "x".repeat(500) }).reason as string).length).toBe(120);
  });
  it("makes trace IDs", () => {
    expect(newTraceId()).toMatch(/^tr_[A-Za-z0-9_-]{8,}$/);
  });
});
