import { describe, expect, it } from "vitest";
import { MAX_GUESTS, parseGuestEmails } from "./guests";

describe("guest emails", () => {
  it("reads commas, semicolons, spaces and new lines, lowercased", () => {
    expect(parseGuestEmails("Ana@Example.com, bo@example.org;cy@example.net\ndee@example.io")).toEqual([
      "ana@example.com",
      "bo@example.org",
      "cy@example.net",
      "dee@example.io",
    ]);
  });
  it("drops duplicates and the client's own address", () => {
    expect(parseGuestEmails("me@x.com, a@x.com, A@x.com", "Me@X.com")).toEqual(["a@x.com"]);
  });
  it("is empty for a blank field", () => {
    expect(parseGuestEmails("  ")).toEqual([]);
  });
  it("refuses a bad address", () => {
    expect(parseGuestEmails("a@x.com, not-an-email")).toEqual({ error: "Please check the guest email “not-an-email”." });
  });
  it("refuses more than the limit", () => {
    const many = Array.from({ length: MAX_GUESTS + 1 }, (_, i) => `g${i}@x.com`).join(",");
    expect(parseGuestEmails(many)).toEqual({ error: `You can invite up to ${MAX_GUESTS} guests.` });
  });
});
