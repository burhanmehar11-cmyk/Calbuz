import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));

const { finishSignIn, safeNext, startSignIn, appOrigin } = await import("./google");

const CLIENT = "test-client.apps.googleusercontent.com";
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const idToken = (claims: object) => `${b64({ alg: "RS256" })}.${b64(claims)}.sig`;
const good = {
  iss: "https://accounts.google.com",
  aud: CLIENT,
  exp: Math.floor(Date.now() / 1000) + 600,
  sub: "1234567890",
  email: "Owner@Example.com",
  email_verified: true,
  name: "Sana Malik",
};

function tokenResponse(claims: object) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id_token: idToken(claims) }), { status: 200 })));
}

beforeEach(() => {
  vi.stubEnv("GOOGLE_CLIENT_ID", CLIENT);
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
  vi.stubEnv("APP_URL", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Google sign-in", () => {
  it("builds a PKCE authorization URL with the callback on our origin", () => {
    const { url, pending } = startSignIn("https://calbuz.vercel.app", "/app/bookings");
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("redirect_uri")).toBe("https://calbuz.vercel.app/api/auth/google/callback");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("state")).toBe(pending.state);
    expect(u.searchParams.get("scope")).toBe("openid email profile");
    expect(pending.next).toBe("/app/bookings");
  });

  it("uses APP_URL for the origin when set", () => {
    vi.stubEnv("APP_URL", "https://calbuz.com/");
    expect(appOrigin("https://preview.vercel.app/api/auth/google/start")).toBe("https://calbuz.com");
  });

  it("only keeps same-site return paths", () => {
    expect(safeNext("/app")).toBe("/app");
    expect(safeNext("//evil.example")).toBeNull();
    expect(safeNext("/\\evil.example")).toBeNull();
    expect(safeNext("https://evil.example")).toBeNull();
    expect(safeNext(null)).toBeNull();
  });

  it("accepts a valid ID token and lower-cases the email", async () => {
    tokenResponse(good);
    await expect(finishSignIn("https://calbuz.vercel.app", "code", "verifier")).resolves.toEqual({
      sub: "1234567890",
      email: "owner@example.com",
      name: "Sana Malik",
    });
  });

  it.each([
    ["another app's token", { aud: "someone-else" }],
    ["a foreign issuer", { iss: "https://evil.example" }],
    ["an expired token", { exp: Math.floor(Date.now() / 1000) - 10 }],
    ["an unverified email", { email_verified: false }],
  ])("rejects %s", async (_, patch) => {
    tokenResponse({ ...good, ...patch });
    await expect(finishSignIn("https://calbuz.vercel.app", "code", "verifier")).rejects.toThrow();
  });

  it("fails when Google refuses the code", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 400 })));
    await expect(finishSignIn("https://calbuz.vercel.app", "bad", "verifier")).rejects.toThrow(/400/);
  });
});
