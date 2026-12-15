"use server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { consoleSettings, platformStaff, users } from "@/db/schema";
import { requireStaffAction, adminEmails } from "@/server/staff";
import { recordEvent } from "@/server/activity";
import { purgeSignIns } from "@/server/admin/networks";

const roles = z.enum(["operations", "support", "finance", "analyst", "revoke"]);
export async function saveStaff(_: unknown, fd: FormData) {
  const ctx = await requireStaffAction("settings.manage", "admin.settings.staff");
  const role = roles.safeParse(fd.get("role"));
  const email = String(fd.get("email") ?? "")
    .toLowerCase()
    .trim();
  if (!role.success || !z.email().safeParse(email).success)
    return { error: "Select a role and a valid account email." };
  const result = await db.transaction(async (tx) => {
    const [user] = await tx
      .select({ id: users.id, google: users.googleId })
      .from(users)
      .where(eq(users.email, email))
      .for("update");
    if (!user) return { error: "No matching CalBuz account." };
    const [existing] = await tx.select().from(platformStaff).where(eq(platformStaff.userId, user.id)).for("update");
    if (user.id === ctx.user.id || adminEmails().has(email) || existing?.role === "owner")
      return { error: "Owner accounts and your own access are protected." };
    const before = existing && !existing.revokedAt ? existing.role : null;
    if (role.data === "revoke") {
      if (!before) return { error: "This account has no active staff access." };
      await tx.update(platformStaff).set({ revokedAt: new Date() }).where(eq(platformStaff.userId, user.id));
    } else {
      if (!user.google) return { error: "Ask this person to sign in with Google before granting staff access." };
      if (before === role.data) return { error: "This role is already assigned." };
      const grant = { role: role.data, grantedAt: new Date(), grantedBy: ctx.user.id, revokedAt: null };
      await tx
        .insert(platformStaff)
        .values({ userId: user.id, ...grant })
        .onConflictDoUpdate({ target: platformStaff.userId, set: grant });
    }
    await recordEvent(
      {
        key: "staff.access_updated",
        category: "staff",
        actor: { type: "staff", id: ctx.user.id },
        target: { type: "user", id: user.id },
        channel: "web",
        result: "ok",
        metadata: { from: before, to: role.data },
      },
      tx,
    );
    return { ok: role.data === "revoke" ? "Staff access revoked." : "Staff role saved." };
  });
  revalidatePath("/admin/settings");
  return result;
}

export async function saveNetworks(_: unknown, fd: FormData) {
  const ctx = await requireStaffAction("settings.manage", "admin.settings.networks");
  const retentionDays = Number(fd.get("retentionDays")),
    sharedThreshold = Number(fd.get("sharedThreshold"));
  if (
    ![7, 14, 30].includes(retentionDays) ||
    !Number.isInteger(sharedThreshold) ||
    sharedThreshold < 2 ||
    sharedThreshold > 20
  )
    return { error: "Choose a retention period and a threshold from 2 to 20." };
  const changes = { retentionDays, sharedThreshold };
  await db.transaction(async (tx) => {
    await tx
      .insert(consoleSettings)
      .values({ id: 1, ...changes })
      .onConflictDoUpdate({ target: consoleSettings.id, set: changes });
    await recordEvent(
      {
        key: "staff.network_settings",
        category: "staff",
        actor: { type: "staff", id: ctx.user.id },
        channel: "web",
        result: "ok",
        metadata: { days: retentionDays, threshold: sharedThreshold },
      },
      tx,
    );
  });
  await purgeSignIns();
  revalidatePath("/admin/settings");
  revalidatePath("/admin/networks");
  return { ok: "Network settings saved." };
}
