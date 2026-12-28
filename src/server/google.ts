import "server-only";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { provenByGoogle } from "./account-access";
import { signupSource } from "./auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import { randomToken } from "@/lib/password";
import { dbErrorCode } from "@/server/db-check";

/**
 * "Continue with Google": OAuth 2.0 authorization code flow with PKCE and a
 * state check, OpenID Connect for the profile. Needs GOOGLE_CLIENT_ID and
 * GOOGLE_CLIENT_SECRET. The redirect URI registered in Google Cloud must be
 * <origin>/api/auth/google/callback.
 */

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const OAUTH_COOKIE = "calbuz_google_oauth";
export const CALLBACK_PATH = "/api/auth/google/callback";

/** Keys as pasted into the host, minus stray spaces, line breaks or quotes. */
function cleanKey(value: string | undefined): string {
  return (value ?? "").trim().replace(/^["']|["']$/g, "").trim();
}
const clientId = () => cleanKey(process.env.GOOGLE_CLIENT_ID);
const clientSecret = () => cleanKey(process.env.GOOGLE_CLIENT_SECRET);

export function googleConfigured(): boolean {
  return Boolean(clientId() && clientSecret());
}

/**
 * Which step of the sign-in broke, with a short code that is safe to show on
 * the login page (never a key or token), so a setup problem can be told apart
 * from a database one.
 */
export class GoogleSignInError extends Error {
  constructor(
    readonly step: "token" | "id_token" | "account",
    readonly reason: string,
    message: string,
  ) {
    super(message);
    this.name = "GoogleSignInError";
  }

  get code(): string {
    return `${this.step}_${this.reason}`.replace(/[^a-z0-9_]/gi, "").slice(0, 60);
  }
}

/** The site's own origin: APP_URL when set, so it matches what Google has on file. */
export function appOrigin(requestUrl: string): string {
  const fromEnv = process.env.APP_URL?.trim().replace(/\/$/, "");
  return fromEnv || new URL(requestUrl).origin;
}

export { safeNext } from "@/lib/safe-next";

export interface PendingSignIn {
  state: string;
  verifier: string;
  next: string | null;
}

export function startSignIn(origin: string, next: string | null) {
  const pending: PendingSignIn = { state: randomToken(24), verifier: randomToken(48), next };
  const challenge = createHash("sha256").update(pending.verifier).digest("base64url");
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: origin + CALLBACK_PATH,
    response_type: "code",
    scope: "openid email profile",
    state: pending.state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return { url: url.toString(), pending };
}

interface GoogleProfile {
  sub: string;
  email: string;
  name: string;
}

/**
 * Swaps the code for tokens and reads the ID token. The token comes straight
 * from Google's token endpoint over TLS, so per OpenID Connect Core 3.1.3.7
 * its signature check may be skipped; issuer, audience and expiry are checked.
 */
export async function finishSignIn(origin: string, code: string, verifier: string): Promise<GoogleProfile> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId(),
      client_secret: clientSecret(),
      redirect_uri: origin + CALLBACK_PATH,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
    cache: "no-store",
  });
  if (!res.ok) {
    // Google answers with e.g. {"error":"invalid_client"}: wrong secret, or
    // "redirect_uri_mismatch", "invalid_grant" (code already used or expired).
    const body = (await res.json().catch(() => ({}))) as { error?: unknown; error_description?: unknown };
    const reason = typeof body.error === "string" ? body.error : `http_${res.status}`;
    throw new GoogleSignInError(
      "token",
      reason,
      `Google token exchange failed (${res.status} ${reason}${typeof body.error_description === "string" ? `: ${body.error_description}` : ""})`,
    );
  }
  const { id_token: idToken } = (await res.json()) as { id_token?: string };
  if (!idToken) throw new GoogleSignInError("id_token", "missing", "Google sent no ID token");

  const payload = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as {
    iss?: string;
    aud?: string;
    exp?: number;
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };
  const issuerOk = payload.iss === "https://accounts.google.com" || payload.iss === "accounts.google.com";
  if (!issuerOk || payload.aud !== clientId()) throw new GoogleSignInError("id_token", "audience", "ID token is not for CalBuz");
  if (!payload.exp || payload.exp * 1000 < Date.now()) throw new GoogleSignInError("id_token", "expired", "ID token has expired");
  if (!payload.sub || !payload.email) throw new GoogleSignInError("id_token", "no_email", "ID token has no account or email");
  if (payload.email_verified !== true) throw new GoogleSignInError("id_token", "unverified", "Google email is not verified");

  const email = payload.email.trim().toLowerCase();
  return { sub: payload.sub, email, name: payload.name?.trim() || email.split("@")[0] };
}

/**
 * Finds the CalBuz account for a Google profile: by Google id, then by email
 * (Google has verified it, so the accounts are linked), else creates one.
 * An account whose address was never proven loses its old password: see provenByGoogle.
 */
export async function upsertGoogleUser(profile: GoogleProfile) {
  try {
    return await findOrCreateGoogleUser(profile);
  } catch (err) {
    throw new GoogleSignInError(
      "account",
      `db_${dbErrorCode(err)}`,
      `Saving the Google account failed: ${err instanceof Error ? err.message : err}`,
    );
  }
}

async function findOrCreateGoogleUser(profile: GoogleProfile) {
  const byGoogle = await db.query.users.findFirst({ where: eq(users.googleId, profile.sub) });
  if (byGoogle) return { user: await provenByGoogle(byGoogle), created: false };

  const byEmail = await db.query.users.findFirst({ where: eq(users.email, profile.email) });
  if (byEmail) {
    const [linked] = await db.update(users).set({ googleId: profile.sub }).where(eq(users.id, byEmail.id)).returning();
    return { user: await provenByGoogle(linked), created: false };
  }

  const [created] = await db
    .insert(users)
    .values({ email: profile.email, name: profile.name, googleId: profile.sub, passwordHash: null, emailConfirmedAt: new Date(), signupSource: await signupSource() })
    .returning();
  return { user: created, created: true };
}
