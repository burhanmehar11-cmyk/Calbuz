import { screenIdentity } from "@/server/workspace-safety";
import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { sendSignupAlert, sendWelcomeEmail } from "@/server/platform-email";
import { recordEventSafe } from "@/server/activity";
import { TRIAL_NEXT, trialAuthPath } from "@/lib/trial";
import { beginTrial } from "@/server/trial";
import { createSession } from "@/server/auth";
import {
  appOrigin,
  finishSignIn,
  GoogleSignInError,
  OAUTH_COOKIE,
  type PendingSignIn,
  upsertGoogleUser,
} from "@/server/google";

function sameString(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Google sends the visitor back here with a one-time code. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const store = await cookies();
  const raw = store.get(OAUTH_COOKIE)?.value;
  store.delete({ name: OAUTH_COOKIE, path: "/api/auth/google" });

  let pending: PendingSignIn | null = null;
  try {
    pending = raw ? (JSON.parse(raw) as PendingSignIn) : null;
  } catch {
    pending = null;
  }
  const code = params.get("code");
  const state = params.get("state");
  if (params.get("error")) {
    const retry = pending?.next === TRIAL_NEXT && state && sameString(state, pending.state);
    redirect(retry ? trialAuthPath("login") + "&error=google_cancelled" : "/login?error=google_cancelled");
  }
  if (!pending || !code || !state || !sameString(state, pending.state)) redirect("/login?error=google_expired");

  let destination: string;
  try {
    const profile = await finishSignIn(appOrigin(request.url), code, pending.verifier);
    const { user, created } = await upsertGoogleUser(profile);
    const sessionId = await createSession(user.id, { method: "google", verifiedEmail: profile.email }, { isNew: created });
    if (!sessionId) return Response.redirect(new URL("/login?error=suspended", request.url));
    await recordEventSafe({
      key: created ? "account.signed_up" : "account.login",
      category: "customer",
      actor: { type: "user", id: user.id },
      target: { type: "user", id: user.id },
      channel: "web",
      result: "ok",
      metadata: { method: "google" },
    });
    if (created) {
      after(() => sendWelcomeEmail(user.id));
      after(() => sendSignupAlert(user.id, "google"));
      await screenIdentity({ ownerId: user.id }, "signup", user.name);
    }
    // Staff heading to /admin go straight there, even on a first sign-in.
    destination =
      pending.next === TRIAL_NEXT
        ? await beginTrial(user.id, sessionId)
        : pending.next?.startsWith("/admin")
          ? pending.next
          : created
            ? "/onboarding"
            : (pending.next ?? "/app");
  } catch (err) {
    console.error("Google sign-in failed:", err instanceof Error ? err.message : err);
    const code = err instanceof GoogleSignInError ? err.code : "session";
    await recordEventSafe({
      key: "account.login",
      category: "security",
      actor: { type: "anonymous" },
      channel: "web",
      result: "failed",
      reasonCode: code,
      metadata: { method: "google" },
    });
    destination = `${pending.next === TRIAL_NEXT ? trialAuthPath("login") + "&" : "/login?"}error=google_failed&code=${encodeURIComponent(code)}`;
  }
  redirect(destination);
}
