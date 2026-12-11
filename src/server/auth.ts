import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { businesses, sessions, users } from "@/db/schema";
import { randomToken, sha256 } from "@/lib/password";

const COOKIE = "calbuz_session";
const SESSION_DAYS = 30;

export async function createSession(userId: string, via: { method: "password" } | { method: "google"; verifiedEmail: string } = { method: "password" }) {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.insert(sessions).values({
    id: sha256(token),
    userId,
    expiresAt,
    authMethod: via.method,
    verifiedEmail: via.method === "google" ? via.verifiedEmail.trim().toLowerCase() : null,
  });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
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
    .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  return row ?? null;
});

/** The signed-in user, or null. Cached per request. */
export const getCurrentUser = cache(async () => (await getCurrentSession())?.user ?? null);

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** The signed-in owner and their business. Sends new owners to onboarding. */
export const requireBusiness = cache(async () => {
  const user = await requireUser();
  const business = await db.query.businesses.findFirst({
    where: eq(businesses.ownerId, user.id),
    orderBy: asc(businesses.createdAt),
  });
  if (!business) redirect("/onboarding");
  return { user, business };
});
