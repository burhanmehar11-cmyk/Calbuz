import "server-only";
import { cache } from "react";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { platformStaff, sessions, type PlatformStaff, type User } from "@/db/schema";
import { roleCan, type Permission } from "@/lib/staff-roles";
import { verifyTotp } from "@/lib/totp";
import { recordEventSafe } from "./activity";
import { getCurrentSession } from "./auth";

/**
 * The access boundary for /admin. Every staff page, server action and route
 * handler calls one of the require* functions below; nothing relies on the
 * sidebar hiding links. A user is staff only while an unrevoked platform_staff
 * row exists, read fresh on every request, so removing a role takes effect on
 * the next request. Staff must pass a TOTP code once per session (and again
 * after MFA_SESSION_HOURS) before any admin data loads.
 */

export const MFA_SESSION_HOURS = 12;
export const MFA_MAX_FAILURES = 5;
export const MFA_LOCK_MINUTES = 15;

export interface StaffContext {
  user: User;
  staff: PlatformStaff;
  sessionId: string;
  mfaVerifiedAt: Date | null;
}

type Gate =
  | { status: "anonymous" }
  | { status: "not_staff"; userId: string }
  | { status: "needs_enrolment"; ctx: StaffContext }
  | { status: "needs_mfa"; ctx: StaffContext }
  | { status: "forbidden"; ctx: StaffContext }
  | { status: "ok"; ctx: StaffContext };

/** The signed-in user's staff record and session, read once per request. */
export const getStaffContext = cache(async (): Promise<StaffContext | { userId: string } | null> => {
  const current = await getCurrentSession();
  if (!current) return null;
  const staff = await db.query.platformStaff.findFirst({
    where: and(eq(platformStaff.userId, current.user.id), isNull(platformStaff.revokedAt)),
  });
  if (!staff) return { userId: current.user.id };
  return { user: current.user, staff, sessionId: current.session.id, mfaVerifiedAt: current.session.staffVerifiedAt };
});

export function mfaFresh(verifiedAt: Date | null, now = new Date()) {
  return !!verifiedAt && now.getTime() - verifiedAt.getTime() < MFA_SESSION_HOURS * 3_600_000;
}

export async function staffGate(permission?: Permission): Promise<Gate> {
  const found = await getStaffContext();
  if (!found) return { status: "anonymous" };
  if (!("staff" in found)) return { status: "not_staff", userId: found.userId };
  if (!found.staff.totpSecret) return { status: "needs_enrolment", ctx: found };
  if (!mfaFresh(found.mfaVerifiedAt)) return { status: "needs_mfa", ctx: found };
  if (permission && !roleCan(found.staff.role, permission)) return { status: "forbidden", ctx: found };
  return { status: "ok", ctx: found };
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
 * For staff pages. Visitors are sent to log in; customers and staff without the
 * permission get a plain 404 (nothing reveals that the console exists) and the
 * attempt is logged; staff without a verified MFA code go to the MFA step.
 */
export async function requireStaff(permission: Permission, where: string): Promise<StaffContext> {
  const gate = await staffGate(permission);
  switch (gate.status) {
    case "ok":
      return gate.ctx;
    case "anonymous":
      redirect("/login?next=/admin");
    case "needs_enrolment":
      redirect("/admin/mfa/setup");
    case "needs_mfa":
      redirect("/admin/mfa");
    default:
      await logDenial(gate, where, permission);
      notFound();
  }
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

/* ---------- MFA secrets at rest ---------- */

export function mfaKeyConfigured(): boolean {
  return (process.env.STAFF_MFA_KEY?.trim().length ?? 0) >= 32;
}

function mfaKey(): Buffer {
  const raw = process.env.STAFF_MFA_KEY?.trim();
  if (!raw || raw.length < 32) throw new Error("STAFF_MFA_KEY is not set (32+ characters).");
  return createHash("sha256").update(raw).digest();
}

export function sealSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", mfaKey(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function openSecret(sealed: string): string {
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || !body) throw new Error("Unreadable secret");
  const decipher = createDecipheriv("aes-256-gcm", mfaKey(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}

/* ---------- MFA checks ---------- */

export type MfaResult = { ok: true } | { ok: false; error: string };

/**
 * Checks a code for this staff member. Counts failures and locks for
 * MFA_LOCK_MINUTES after MFA_MAX_FAILURES; rejects a code already used.
 * `pending` checks the enrolment secret and, on success, makes it the active one.
 */
export async function checkStaffCode(ctx: StaffContext, code: string, pending: boolean, now = new Date()): Promise<MfaResult> {
  const row = await db.query.platformStaff.findFirst({
    where: and(eq(platformStaff.userId, ctx.user.id), isNull(platformStaff.revokedAt)),
  });
  if (!row) return { ok: false, error: "Not found" };
  if (row.mfaLockedUntil && row.mfaLockedUntil > now) {
    return { ok: false, error: "Too many wrong codes. Try again in a few minutes." };
  }
  const sealed = pending ? row.totpPendingSecret : row.totpSecret;
  if (!sealed) return { ok: false, error: pending ? "Start the setup again." : "Set up your authenticator first." };

  const step = verifyTotp(openSecret(sealed), code, now, pending ? null : row.totpLastStep);
  if (step === null) {
    const failures = row.mfaFailures + 1;
    const lock = failures >= MFA_MAX_FAILURES;
    await db
      .update(platformStaff)
      .set({
        mfaFailures: lock ? 0 : failures,
        mfaLockedUntil: lock ? new Date(now.getTime() + MFA_LOCK_MINUTES * 60_000) : row.mfaLockedUntil,
      })
      .where(eq(platformStaff.userId, row.userId));
    await recordEventSafe({
      key: pending ? "staff.mfa_enrolment" : "staff.mfa_check",
      category: "security",
      actor: { type: "staff", id: row.userId },
      channel: "web",
      result: "failed",
      reasonCode: lock ? "locked" : "wrong_code",
    });
    return { ok: false, error: lock ? "Too many wrong codes. Try again in 15 minutes." : "That code didn't match. Check the time on your phone and try again." };
  }

  await db.transaction(async (tx) => {
    await tx
      .update(platformStaff)
      .set({
        totpLastStep: step,
        mfaFailures: 0,
        mfaLockedUntil: null,
        ...(pending ? { totpSecret: sealed, totpPendingSecret: null, totpEnrolledAt: now } : {}),
      })
      .where(eq(platformStaff.userId, row.userId));
    await tx.update(sessions).set({ staffVerifiedAt: now }).where(eq(sessions.id, ctx.sessionId));
  });
  // The action redirects to /admin and that page renders in this same request,
  // reading the per-request cached context: bring it up to date.
  ctx.mfaVerifiedAt = now;
  if (pending) ctx.staff = { ...ctx.staff, totpSecret: sealed, totpPendingSecret: null, totpEnrolledAt: now };
  ctx.staff.totpLastStep = step;
  await recordEventSafe({
    key: pending ? "staff.mfa_enrolment" : "staff.mfa_check",
    category: "staff",
    actor: { type: "staff", id: row.userId },
    channel: "web",
    result: "ok",
  });
  return { ok: true };
}
