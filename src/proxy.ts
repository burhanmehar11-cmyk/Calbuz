import { eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses, bookings, singleUseLinks } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { NextResponse, type NextRequest } from "next/server";

const COOKIE = "calbuz_session";
/** Keep in step with SESSION_DAYS in src/server/auth.ts. */
const MAX_AGE = 400 * 86_400;

// A previously copied iframe must also stop working after a downgrade. Only
// framed navigations need this lookup. Normal booking links remain public.
async function checkFrame(path: string) {
  const [, slug, token] = path.split("/");
  let filter = eq(businesses.slug, slug);
  if (token && (slug === "b" || slug === "s")) {
    const target = slug === "b"
      ? await db.query.bookings.findFirst({ where: eq(bookings.manageToken, token), columns: { businessId: true } })
      : await db.query.singleUseLinks.findFirst({ where: eq(singleUseLinks.token, token), columns: { businessId: true } });
    if (!target) return new NextResponse(null, { status: 404 });
    filter = eq(businesses.id, target.businessId);
  }
  const account = await db.query.businesses.findFirst({ where: filter, columns: { plan: true } });
  const headers = { "Cache-Control": "private, no-store", Vary: "Sec-Fetch-Dest" };
  if (!account || !hasPro(account)) {
    return new NextResponse("Open the booking link in a new tab.", { status: 403, headers });
  }
  return NextResponse.next({ headers });
}

/**
 * For signed-in pages:
 * - with no session cookie, go to the login page and come back here after;
 * - with one, send it back with a fresh expiry, so people stay signed in
 *   until they log out (the server renews the session itself the same way).
 * Pages and actions still check the session themselves; this only helps.
 */
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (!/^\/(app|admin|onboarding)(\/|$)/.test(path)) return checkFrame(path);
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
  matcher: [
    "/app/:path*", "/onboarding/:path*", "/admin/:path*",
    { source: "/:slug/:service?", has: [{ type: "header", key: "sec-fetch-dest", value: "(iframe|frame|object|embed)" }] },
  ],
};
