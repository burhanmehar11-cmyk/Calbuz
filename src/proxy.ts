import { NextResponse, type NextRequest } from "next/server";

const COOKIE = "calbuz_session";
/** Keep in step with SESSION_DAYS in src/server/auth.ts. */
const MAX_AGE = 400 * 86_400;

/**
 * For signed-in pages:
 * - with no session cookie, go to the login page and come back here after;
 * - with one, send it back with a fresh expiry, so people stay signed in
 *   until they log out (the server renews the session itself the same way).
 * Pages and actions still check the session themselves; this only helps.
 */
export function proxy(request: NextRequest) {
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) {
    // The admin console answers for itself; actions and other methods aren't redirected.
    if (request.method !== "GET" || request.nextUrl.pathname.startsWith("/admin")) return NextResponse.next();
    const login = new URL("/login", request.url);
    login.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(login);
  }
  const res = NextResponse.next();
  res.cookies.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
  return res;
}

export const config = {
  matcher: ["/app/:path*", "/onboarding/:path*", "/admin/:path*"],
};
