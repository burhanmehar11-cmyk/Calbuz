import { redirect } from "next/navigation";
import { safeNext } from "@/lib/safe-next";
import { SPLASH_PARAM } from "@/lib/signin-splash";
import { getCurrentUser, ownDashboard } from "@/server/auth";

/** Someone already signed in who lands on log in or sign up goes on to where they were heading. */
export async function SignedInRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, sp] = await Promise.all([getCurrentUser(), searchParams]);
  // With an error to show (say, the admin console asking for Google sign-in), stay: redirecting could loop.
  if (user && !sp.error) {
    const next = safeNext(typeof sp.next === "string" ? sp.next : null) ?? "/app";
    if (await ownDashboard(user.id)) redirect(next);
    // With the welcome animation, like a fresh sign-in (see SPLASH_PARAM).
    redirect(`${next}${next.includes("?") ? "&" : "?"}${SPLASH_PARAM}=1`);
  }
  return null;
}
