import { expect, test } from "vitest";
import { entrySource, signInIp, sourceLabel } from "./acquisition";
import { roleCan } from "./staff-roles";

const home = new URL("https://www.calbuz.com/");
test("signup source uses a campaign over the referring domain without tracking paths", () => {
  expect(entrySource(new URL("?utm_source=ProductHunt&ref=other", home), "https://google.com")).toBe("producthunt");
  expect(entrySource(new URL("?ref=link", home), null)).toBe("link");
  expect(entrySource(home, "https://www.google.com/search?q=abc")).toBe("google.com");
  expect(entrySource(home, "https://calbuz.com/signup")).toBeNull();
  for (const value of ["=cmd", "@spam", "alice@example.com", "203.0.113.50", "bad\nsource", "a".repeat(81)]) {
    expect(sourceLabel(value)).toBeNull();
  }
});
test("sign-in IP uses only a single valid Vercel address in production", () => {
  const headers = new Headers({ "x-forwarded-for": "192.0.2.4" });
  expect(signInIp(headers, true, false)).toBeNull();
  expect(signInIp(headers, false, false)).toBeNull();
  headers.set("x-vercel-forwarded-for", "2001:db8:0::2");
  expect(signInIp(headers, true, false)).toBe("2001:db8::2");
  headers.set("x-vercel-forwarded-for", "203.0.113.42, 203.0.113.43");
  expect(signInIp(headers, true, false)).toBeNull();
});
test("only platform owners manage staff, shared IP data and plans", () => {
  for (const permission of ["settings.manage", "networks.view", "plans.edit"] as const) {
    expect(roleCan("owner", permission)).toBe(true);
    for (const role of ["support", "finance", "operations", "analyst"] as const)
      expect(roleCan(role, permission)).toBe(false);
  }
});
