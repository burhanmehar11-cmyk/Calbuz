"use server";

import { timingSafeEqual, createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { and, count, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, platformStaff } from "@/db/schema";
import { recordEvent, recordEventSafe } from "@/server/activity";
import { bootstrapEnabled } from "@/server/admin/bootstrap";
import { getCurrentUser } from "@/server/auth";

export type BootstrapState = { error?: string } | undefined;

function tokenMatches(given: string): boolean {
  const want = process.env.ADMIN_BOOTSTRAP_TOKEN?.trim() ?? "";
  const a = createHash("sha256").update(given.trim()).digest();
  const b = createHash("sha256").update(want).digest();
  return want.length >= 24 && timingSafeEqual(a, b);
}

/**
 * One-time: makes the signed-in, Google-verified account the first platform
 * owner. Works only while ADMIN_BOOTSTRAP_TOKEN is set and no owner exists.
 * Five wrong tokens in 15 minutes close it for a while.
 */
export async function claimOwner(_: BootstrapState, fd: FormData): Promise<BootstrapState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin/bootstrap");
  if (!bootstrapEnabled()) return { error: "Owner setup is closed." };
  if (!user.googleId) return { error: "Sign in with Google first, so your email is verified." };

  const since = new Date(Date.now() - 15 * 60_000);
  const [{ failures }] = await db
    .select({ failures: count() })
    .from(activityEvents)
    .where(and(eq(activityEvents.key, "staff.bootstrap"), eq(activityEvents.result, "failed"), gt(activityEvents.occurredAt, since)));
  if (failures >= 5) return { error: "Too many attempts. Try again in 15 minutes." };

  if (!tokenMatches(String(fd.get("token") ?? ""))) {
    await recordEventSafe({
      key: "staff.bootstrap",
      category: "security",
      actor: { type: "user", id: user.id },
      channel: "web",
      result: "failed",
      reasonCode: "wrong_token",
    });
    return { error: "That setup token is wrong." };
  }

  const created = await db.transaction(async (tx) => {
    const owner = await tx.query.platformStaff.findFirst({
      where: and(eq(platformStaff.role, "owner"), isNull(platformStaff.revokedAt)),
    });
    if (owner) return false;
    await tx
      .insert(platformStaff)
      .values({ userId: user.id, role: "owner" })
      .onConflictDoUpdate({ target: platformStaff.userId, set: { role: "owner", revokedAt: null, grantedAt: new Date() } });
    await recordEvent(
      {
        key: "staff.bootstrap",
        category: "staff",
        actor: { type: "user", id: user.id },
        target: { type: "user", id: user.id },
        channel: "web",
        result: "ok",
        metadata: { role: "owner" },
      },
      tx,
    );
    return true;
  });
  if (!created) return { error: "A platform owner already exists. Ask them for access." };
  redirect("/admin/mfa/setup");
}
