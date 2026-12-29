import { SPLASH_COOKIE } from "@/lib/signin-splash";
import { rememberSignIn } from "./admin/networks";
import { SOURCE_COOKIE, sourceLabel } from "@/lib/acquisition";
import { effectiveBusiness } from "@/lib/access";
import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, eq, gt, isNotNull, notExists } from "drizzle-orm";
import { db } from "@/db";
import { businesses, sessions, users } from "@/db/schema";
import { randomToken, sha256 } from "@/lib/password";
import { portalMember } from "./team-portal";

export const SESSION_COOKIE = "calbuz_session";
/** Which of the owner's brands (workspaces) the app shows. */
export const WORKSPACE_COOKIE = "calbuz_ws";
const COOKIE = SESSION_COOKIE;
/**
 * Sessions last until the person logs out: each day they use CalBuz the
 * session moves forward to SESSION_DAYS from then (src/proxy.ts does the
 * same for the browser cookie). 400 days is the longest browsers keep a cookie.
 */
export const SESSION_DAYS = 400;
const DAY = 86_400_000;

export async function signupSource() {
  return sourceLabel((await cookies()).get(SOURCE_COOKIE)?.value) ?? "direct / unknown";
}

function suspendedOwner(userId: string | typeof users.id) {
  return db.select({ id: businesses.id }).from(businesses)
    .where(and(eq(businesses.ownerId, userId), isNotNull(businesses.suspendedAt)));
}

export async function createSession(
  userId: string,
  via: { method: "password" } | { method: "google"; verifiedEmail: string } = { method: "password" },
  opts: { isNew?: boolean } = {},
) {
  if ((await suspendedOwner(userId).limit(1)).length) return null;
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY);
  await db.insert(sessions).values({
    id: sha256(token),
    userId,
    expiresAt,
    authMethod: via.method,
    verifiedEmail: via.method === "google" ? via.verifiedEmail.trim().toLowerCase() : null,
  });
  await rememberSignIn(userId);
  const store = await cookies();
  if (store.has(SOURCE_COOKIE)) store.delete(SOURCE_COOKIE);
  store.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
  // Plays the logo animation once on the next page. Readable by the page script; holds nothing secret.
  if (!(await ownDashboard(userId))) store.set(SPLASH_COOKIE, opts.isNew ? "new" : "in", { path: "/", sameSite: "lax", maxAge: 60, secure: process.env.NODE_ENV === "production" });
  return sha256(token);
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.id, sha256(token)));
  store.delete(COOKIE);
}

/** The signed-in session and its user, or null. Cached per request. */
export const getCurrentSession = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  // Signed-in views are per request: keep them (and the clock read below) out of prerenders.
  await io();
  const [row] = await db
    .select({ user: users, session: sessions })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date()), notExists(suspendedOwner(users.id))))
    .limit(1);
  if (row && row.session.expiresAt.getTime() < Date.now() + (SESSION_DAYS - 1) * DAY) {
    // In use: keep it alive (at most one write a day).
    const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY);
    await db.update(sessions).set({ expiresAt }).where(eq(sessions.id, row.session.id));
    row.session.expiresAt = expiresAt;
  }
  return row ?? null;
});

/** The signed-in user, or null. Cached per request. */
export const getCurrentUser = cache(async () => (await getCurrentSession())?.user ?? null);

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** The brand an owner works in: the one they picked last (WORKSPACE_COOKIE), else the first. Null for someone without a business. */
export const openedBusiness = cache(async (userId: string) => {
  const picked = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const owned = await db.query.businesses.findMany({
    where: eq(businesses.ownerId, userId),
    orderBy: [asc(businesses.createdAt), asc(businesses.id)],
  });
  const business = owned.find((b) => b.id === picked) ?? owned[0];
  return business ? effectiveBusiness(business) : null;
});

/** Whether this login opens a dashboard or staff schedule with the business's own brand: no CalBuz animation then. */
export async function ownDashboard(userId: string) {
  const business = (await openedBusiness(userId)) ?? (await portalMember(userId))?.business;
  return !!business && effectiveBusiness(business).dashboardBrand;
}

/** The signed-in owner and their business. Sends new owners to onboarding. */
export const requireBusiness = cache(async () => {
  const user = await requireUser();
  const business = await openedBusiness(user.id);
  if (!business) redirect("/onboarding");
  if (business.suspendedAt) redirect("/login?error=suspended");
  return { user, business };
});
