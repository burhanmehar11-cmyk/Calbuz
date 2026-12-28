import { describe, expect, it } from "vitest";
import { cleanCode, CODE_TRIES, codeHash, CODES_PER_SIGNUP, locked, newCode, PASSWORD_TRIES, sameHash } from "./login-rules";

describe("sign-up codes", () => {
  it("are always six digits", () => {
    for (let i = 0; i < 500; i++) expect(newCode()).toMatch(/^\d{6}$/);
  });
  it("are read however they're pasted", () => {
    expect(cleanCode(" 012 345 ")).toBe("012345");
    expect(cleanCode("012-345")).toBe("012345");
    expect(cleanCode("your code is 012345")).toBe("012345");
  });
  it("only fit the sign-up they were sent for", () => {
    expect(sameHash(codeHash("a", "123456"), codeHash("a", "123456"))).toBe(true);
    expect(sameHash(codeHash("a", "123456"), codeHash("b", "123456"))).toBe(false);
    expect(sameHash(codeHash("a", "123456"), "")).toBe(false);
  });
  it("can't be guessed within the tries allowed", () => {
    expect((CODE_TRIES * CODES_PER_SIGNUP) / 1_000_000).toBeLessThan(1 / 20_000);
  });
});

describe("wrong passwords", () => {
  const failed = (n: number) => Array.from({ length: n }, () => ({ result: "failed" }));
  it("lock the account after enough in a row", () => {
    expect(locked(failed(PASSWORD_TRIES - 1))).toBe(false);
    expect(locked(failed(PASSWORD_TRIES))).toBe(true);
  });
  it("start again after a good login or a new password", () => {
    expect(locked([...failed(3), { result: "ok" }, ...failed(PASSWORD_TRIES)])).toBe(false);
    expect(locked([{ result: "ok" }, ...failed(PASSWORD_TRIES)])).toBe(false);
  });
});
