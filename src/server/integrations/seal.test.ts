import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("token sealing", () => {
  beforeAll(() => {
    process.env.INTEGRATIONS_KEY = Buffer.alloc(32, 7).toString("base64");
  });

  it("round-trips and never stores the token in clear", async () => {
    const { seal, unseal } = await import("./seal");
    const sealed = seal("ya29.secret-token");
    expect(sealed).not.toContain("secret-token");
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(unseal(sealed)).toBe("ya29.secret-token");
    expect(seal("same")).not.toBe(seal("same")); // fresh IV each time
  });

  it("refuses a tampered token", async () => {
    const { seal, unseal } = await import("./seal");
    const parts = seal("token").split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => unseal(parts.join("."))).toThrow();
  });

  it("can't be read with another key", async () => {
    const { seal, unseal } = await import("./seal");
    const sealed = seal("token");
    process.env.INTEGRATIONS_KEY = Buffer.alloc(32, 9).toString("base64");
    expect(() => unseal(sealed)).toThrow();
  });
});
