"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { platformStaff } from "@/db/schema";
import { generateTotpSecret } from "@/lib/totp";
import { checkStaffCode, getStaffContext, mfaKeyConfigured, sealSecret } from "@/server/staff";

export type MfaState = { error?: string } | undefined;

async function staffOrFail() {
  const ctx = await getStaffContext();
  if (!ctx || !("staff" in ctx)) throw new Error("Not found");
  return ctx;
}

/** Starts (or restarts) enrolment with a fresh secret. Only before a secret is active. */
export async function startEnrolment(): Promise<void> {
  const ctx = await staffOrFail();
  if (ctx.staff.totpSecret) redirect("/admin/mfa");
  if (!mfaKeyConfigured()) throw new Error("STAFF_MFA_KEY is not set.");
  await db
    .update(platformStaff)
    .set({ totpPendingSecret: sealSecret(generateTotpSecret()) })
    .where(eq(platformStaff.userId, ctx.user.id));
  redirect("/admin/mfa/setup");
}

export async function confirmEnrolment(_: MfaState, fd: FormData): Promise<MfaState> {
  const ctx = await staffOrFail();
  const result = await checkStaffCode(ctx, String(fd.get("code") ?? ""), true);
  if (!result.ok) return { error: result.error };
  redirect("/admin");
}

export async function verifyCode(_: MfaState, fd: FormData): Promise<MfaState> {
  const ctx = await staffOrFail();
  const result = await checkStaffCode(ctx, String(fd.get("code") ?? ""), false);
  if (!result.ok) return { error: result.error };
  redirect("/admin");
}
