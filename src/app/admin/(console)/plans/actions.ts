"use server";
import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { businesses, supportNotes } from "@/db/schema";
import { onTrial } from "@/lib/access";
import { requireStaffAction } from "@/server/staff";
import { recordEvent } from "@/server/activity";
import { PLAN_NAME } from "@/server/billing/paddle";
import { syncBrandPlans } from "@/server/brands";

const schema = z.object({
  id: z.uuid(),
  plan: z.enum(["free", "starter", "business", "pro_days"]),
  previous: z.enum(["free", "starter", "business", "trial"]),
  reason: z.string().trim().min(4).max(200),
  days: z.coerce.number().int().min(1).max(365).optional(),
});
export async function setPlan(_: unknown, fd: FormData) {
  const ctx = await requireStaffAction("plans.edit", "admin.plans.update");
  const input = schema.safeParse(Object.fromEntries(fd));
  if (!input.success) return { error: "Select a workspace plan, enter a reason (4–200 characters) and, for free Pro, 1–365 days." };
  const { id, plan, previous, reason } = input.data;
  if (plan === "pro_days") return giveProForDays(ctx.user.id, id, previous, input.data.days ?? 30, reason);
  const result = await db.transaction(async (tx) => {
    const [b] = await tx.select().from(businesses).where(eq(businesses.id, id)).for("update");
    if (!b) return { error: "Workspace not found." };
    if (b.suspendedAt) return { error: "Restore this workspace before changing its plan." };
    if (b.brandOf) return { error: "This is a brand of another workspace and follows its plan. Change the main workspace." };
    if (b.paddleSubscriptionId && b.subscriptionStatus !== "canceled")
      return { error: "Manage this subscription through Paddle." };
    const from = onTrial(b) ? "trial" : b.plan;
    if (previous !== from) return { error: "This plan changed. Refresh before editing." };
    if (plan === from) return { error: "Choose a different plan." };
    await tx
      .update(businesses)
      .set({ plan, ...(from === "trial" ? { trialEndsAt: sql`now()` } : {}) })
      .where(eq(businesses.id, id));
    await syncBrandPlans(tx, id, plan);
    await tx
      .insert(supportNotes)
      .values({
        businessId: id,
        authorId: ctx.user.id,
        body: `Changed access from ${from === "trial" ? "Pro trial" : PLAN_NAME[from]} to ${PLAN_NAME[plan]}. ${reason}`,
      });
    await recordEvent(
      {
        key: "staff.plan_changed",
        category: "staff",
        businessId: id,
        actor: { type: "staff", id: ctx.user.id },
        channel: "web",
        target: { type: "workspace", id },
        result: "ok",
        metadata: { from, to: plan },
      },
      tx,
    );
    return { ok: `Access updated to ${PLAN_NAME[plan]}.` };
  });
  if (result.ok) {
    revalidatePath("/admin", "layout");
    revalidatePath("/app", "layout");
  }
  return result;
}

/**
 * Pro for a set number of days, then Free again on its own: the workspace stays on
 * the Free plan with a Pro trial that ends then (see onTrial). Paying through Paddle
 * moves it to a paid plan, so the end date no longer applies.
 */
async function giveProForDays(staffId: string, id: string, previous: string, days: number, reason: string) {
  const result = await db.transaction(async (tx) => {
    const [b] = await tx.select().from(businesses).where(eq(businesses.id, id)).for("update");
    if (!b) return { error: "Workspace not found." };
    if (b.suspendedAt) return { error: "Restore this workspace before changing its plan." };
    if (b.paddleSubscriptionId && b.subscriptionStatus !== "canceled")
      return { error: "Manage this subscription through Paddle." };
    const from = onTrial(b) ? "trial" : b.plan;
    if (previous !== from) return { error: "This plan changed. Refresh before editing." };
    if (from === "business") return { error: "This workspace is on Team. Move it to Free or Pro first." };
    if (b.brandOf) return { error: "This is a brand of another workspace and follows its plan. Change the main workspace." };
    const [u] = await tx
      .update(businesses)
      .set({ plan: "free", paddleSubscriptionId: null, trialEndsAt: sql`now() + make_interval(days => ${days})` })
      .where(eq(businesses.id, id))
      .returning({ until: businesses.trialEndsAt });
    await syncBrandPlans(tx, id, "free");
    const until = u.until!.toISOString().slice(0, 10);
    await tx.insert(supportNotes).values({
      businessId: id,
      authorId: staffId,
      body: `Gave Pro free for ${days} days (was ${from === "trial" ? "Pro trial" : PLAN_NAME[from]}), until ${until}; returns to Free then unless they subscribe. ${reason}`,
    });
    await recordEvent(
      {
        key: "staff.plan_changed",
        category: "staff",
        businessId: id,
        actor: { type: "staff", id: staffId },
        channel: "web",
        target: { type: "workspace", id },
        result: "ok",
        metadata: { from, to: "pro_days", days, until },
      },
      tx,
    );
    return { ok: `Pro is on until ${until} UTC, then the workspace returns to Free unless they subscribe.` };
  });
  if (result.ok) {
    revalidatePath("/admin", "layout");
    revalidatePath("/app", "layout");
  }
  return result;
}
