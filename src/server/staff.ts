import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { platformStaff, type PlatformStaff, type User } from "@/db/schema";
import { parseAdminEmails, roleCan, type Permission } from "@/lib/staff-roles";
import { recordEventSafe } from "./activity";
import { getCurrentSession } from "./auth";

/**
 * The access boundary for /admin. Every staff page, server action and route
 * handler calls one of the require* functions below; nothing relies on the
 * sidebar hiding links.
 *
 * Staff must be signed in WITH GOOGLE in this session: a password session never
 * opens the console, even for an admin address (a password account could have
 * been registered with someone else's email before they first used Google).
 *
 *  - Addresses in the ADMIN_EMAILS setting are platform owners when the
 *    session's Google-verified address matches. Removing an address takes
 *    effect on the next request.
 *  - Other roles come from an unrevoked platform_staff row (npm run admin).
 */

export interface StaffContext {
  user: User;
  staff: PlatformStaff;
  sessionId: string;
  /** "admin_emails": owner through the ADMIN_EMAILS setting; "granted": a platform_staff row. */
  source: "admin_emails" | "granted";
}

type Gate =
  | { status: "anonymous" }
  | { status: "needs_google" }
  | { status: "not_staff"; userId: string }
  | { status: "forbidden"; ctx: StaffContext }
  | { status: "ok"; ctx: StaffContext };

type Found = { kind: "staff"; ctx: StaffContext } | { kind: "needs_google" } | { kind: "not_staff"; userId: string } | null;

export function adminEmails(): Set<string> {
  return parseAdminEmails(process.env.ADMIN_EMAILS);
}

export const GOOGLE_ADMIN_SIGN_IN = "/api/auth/google/start?next=/admin";

/** The signed-in user's staff standing for this session, read once per request. */
export const getStaffContext = cache(async (): Promise<Found> => {
  const current = await getCurrentSession();
  if (!current) return null;
  const { user, session } = current;
  const viaGoogle = session.authMethod === "google" && !!session.verifiedEmail;
  const admins = adminEmails();
  const row = await db.query.platformStaff.findFirst({
    where: and(eq(platformStaff.userId, user.id), isNull(platformStaff.revokedAt)),
  });

  if (viaGoogle && admins.has(session.verifiedEmail!)) {
    const staff: PlatformStaff = row
      ? { ...row, role: "owner" }
      : {
          userId: user.id,
          role: "owner",
          totpSecret: null,
          totpPendingSecret: null,
          totpEnrolledAt: null,
          totpLastStep: null,
          mfaFailures: 0,
          mfaLockedUntil: null,
          grantedBy: null,
          grantedAt: session.createdAt,
          revokedAt: null,
        };
    return { kind: "staff", ctx: { user, staff, sessionId: session.id, source: "admin_emails" } };
  }
  if (row) {
    return viaGoogle ? { kind: "staff", ctx: { user, staff: row, sessionId: session.id, source: "granted" } } : { kind: "needs_google" };
  }
  // An admin address signed in with a password: ask for Google, reveal nothing else.
  if (!viaGoogle && admins.has(user.email.toLowerCase())) return { kind: "needs_google" };
  return { kind: "not_staff", userId: user.id };
});

export async function staffGate(permission?: Permission): Promise<Gate> {
  const found = await getStaffContext();
  if (!found) return { status: "anonymous" };
  if (found.kind === "needs_google") return { status: "needs_google" };
  if (found.kind === "not_staff") return { status: "not_staff", userId: found.userId };
  if (permission && !roleCan(found.ctx.staff.role, permission)) return { status: "forbidden", ctx: found.ctx };
  return { status: "ok", ctx: found.ctx };
}

/** One denial record per request, though the layout and the page both check. */
const denialSeen = cache(() => ({ logged: false }));

async function logDenial(gate: Gate, where: string, permission?: Permission) {
  if (gate.status !== "not_staff" && gate.status !== "forbidden") return;
  const seen = denialSeen();
  if (seen.logged) return;
  seen.logged = true;
  const userId = gate.status === "not_staff" ? gate.userId : gate.ctx.user.id;
  await recordEventSafe({
    key: "staff.access_denied",
    category: "security",
    actor: { type: gate.status === "forbidden" ? "staff" : "user", id: userId },
    channel: "web",
    result: "denied",
    reasonCode: gate.status === "forbidden" ? "missing_permission" : "not_staff",
    metadata: { area: where.slice(0, 60), permission: permission ?? null },
  });
}

/**
 * For staff pages. Visitors, and staff on a password session, are sent to sign
 * in with Google; customers and staff without the permission get a plain 404
 * (nothing reveals that the console exists) and the attempt is logged.
 */
export async function requireStaff(permission: Permission, where: string): Promise<StaffContext> {
  const gate = await staffGate(permission);
  if (gate.status === "ok") return gate.ctx;
  if (gate.status === "anonymous" || gate.status === "needs_google") redirect(GOOGLE_ADMIN_SIGN_IN);
  await logDenial(gate, where, permission);
  notFound();
}

/** For server actions: same checks, but a refusal is an error, never a redirect into data. */
export async function requireStaffAction(permission: Permission, where: string): Promise<StaffContext> {
  const gate = await staffGate(permission);
  if (gate.status === "ok") return gate.ctx;
  await logDenial(gate, where, permission);
  throw new Error("Not found");
}

/** For route handlers: a 404 response on refusal. */
export async function requireStaffApi(
  permission: Permission,
  where: string,
): Promise<{ ok: true; ctx: StaffContext } | { ok: false; response: Response }> {
  const gate = await staffGate(permission);
  if (gate.status === "ok") return { ok: true, ctx: gate.ctx };
  await logDenial(gate, where, permission);
  return {
    ok: false,
    response: Response.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } }),
  };
}
