import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { appOrigin, googleConfigured, OAUTH_COOKIE, safeNext, startSignIn } from "@/server/google";

/** Sends the visitor to Google's account chooser. */
export async function GET(request: Request) {
  // Read first: without it, a build made without the keys would answer "off" forever.
  const next = safeNext(new URL(request.url).searchParams.get("next"));
  if (!googleConfigured()) redirect("/login?error=google_off");
  const origin = appOrigin(request.url);
  const { url, pending } = startSignIn(origin, next);
  (await cookies()).set(OAUTH_COOKIE, JSON.stringify(pending), {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax", // sent on Google's top-level redirect back to us
    path: "/api/auth/google",
    maxAge: 10 * 60,
  });
  redirect(url);
}
