import { entrySource, SOURCE_COOKIE } from "@/lib/acquisition";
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
    const target =
      slug === "b"
        ? await db.query.bookings.findFirst({ where: eq(bookings.manageToken, token), columns: { businessId: true } })
        : await db.query.singleUseLinks.findFirst({
            where: eq(singleUseLinks.token, token),
            columns: { businessId: true },
          });
    if (!target) return new NextResponse(null, { status: 404 });
    filter = eq(businesses.id, target.businessId);
  }
  const account = await db.query.businesses.findFirst({
    where: filter,
    columns: { suspendedAt: true, plan: true, trialEndsAt: true, paddleSubscriptionId: true },
  });
  const headers = { "Cache-Control": "private, no-store", Vary: "Sec-Fetch-Dest" };
  if (account?.suspendedAt) return new NextResponse(null, { status: 404, headers });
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
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const host = request.headers.get("host")?.split(":")[0]?.toLowerCase();
  const firstParty =
    !host ||
    ["calbuz.com", "www.calbuz.com", "localhost", "127.0.0.1", "[", "0.0.0.0"].includes(host) ||
    host.endsWith(".vercel.app") ||
    host === new URL(process.env.APP_URL || "http://localhost").hostname;
  if (!firstParty) {
    // Only verified domains attached to this deployment may serve a booking page.
    const b = await db.query.businesses.findFirst({
      where: eq(businesses.customDomain, host),
      columns: { id: true, slug: true, suspendedAt: true, plan: true, trialEndsAt: true, paddleSubscriptionId: true },
    });
    if (!b || b.suspendedAt || !hasPro(b)) return new NextResponse("Domain unavailable", { status: 404 });
    if (path === "/") {
      const url = request.nextUrl.clone();
      url.pathname = "/" + b.slug;
      return NextResponse.rewrite(url, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (path === "/" + b.slug || path.startsWith("/" + b.slug + "/") || path === "/api/availability") {
      return NextResponse.next();
    }
    if (path.startsWith("/b/")) {
      const visit = await db.query.bookings.findFirst({
        where: eq(bookings.manageToken, path.split("/")[2]),
        columns: { businessId: true },
      });
      if (!visit || visit.businessId !== b.id) return new NextResponse(null, { status: 404 });
      return NextResponse.next();
    }
    const canonical = new URL("https://www.calbuz.com");
    canonical.pathname = path;
    canonical.search = request.nextUrl.search;
    return NextResponse.redirect(canonical, 303);
  }
  if (/^\/(?:login|signup|pricing|features|solutions|blog|help|integrations|support|about|terms|privacy|refunds)?(?:\/.*)?$/.test(path)
    && request.method === "GET" && !request.cookies.has(COOKIE)
    && !request.headers.has("next-router-prefetch") && !request.headers.has("rsc")
    && request.headers.get("sec-fetch-dest") !== "iframe") {
    const res = NextResponse.next();
    const source = entrySource(request.nextUrl, request.headers.get("referer"));
    if (source && !request.cookies.has(SOURCE_COOKIE)) {
      res.cookies.set(SOURCE_COOKIE, source, {path:"/", httpOnly:true, sameSite:"lax",
        secure:process.env.NODE_ENV === "production", maxAge:30*86400});
      res.headers.set("Cache-Control", "private, no-store");
    }
    return res;
  }
  if (path === "/") return NextResponse.next();
  if (!/^\/(app|admin|onboarding)(\/|$)/.test(path))
    return /^(iframe|frame|object|embed)$/.test(request.headers.get("sec-fetch-dest") ?? "")
      ? checkFrame(path)
      : NextResponse.next();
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
    "/",
    {
      source: "/((?!_next|.*\\..*).*)",
      missing: [
        { type: "host", value: "(localhost|127\\.0\\.0\\.1|calbuz\\.com|www\\.calbuz\\.com|.*\\.vercel\\.app)" },
      ],
    },
    "/login", "/signup", "/pricing", "/features/:path*", "/solutions/:path*", "/blog/:path*", "/help/:path*", "/integrations/:path*", "/support", "/about", "/terms", "/privacy", "/refunds",
    "/app/:path*",
    "/onboarding/:path*",
    "/admin/:path*",
    {
      source: "/:slug/:service?",
      has: [{ type: "header", key: "sec-fetch-dest", value: "(iframe|frame|object|embed)" }],
    },
  ],
};
