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

const schema = z.object({
  id: z.uuid(),
  plan: z.enum(["free", "starter", "business"]),
  previous: z.enum(["free", "starter", "business", "trial"]),
  reason: z.string().trim().min(4).max(200),
});
export async function setPlan(_: unknown, fd: FormData) {
  const ctx = await requireStaffAction("plans.edit", "admin.plans.update");
  const input = schema.safeParse(Object.fromEntries(fd));
  if (!input.success) return { error: "Select a workspace plan and enter a reason (4–200 characters)." };
  const { id, plan, previous, reason } = input.data;
  const result = await db.transaction(async (tx) => {
    const [b] = await tx.select().from(businesses).where(eq(businesses.id, id)).for("update");
    if (!b) return { error: "Workspace not found." };
    if (b.paddleSubscriptionId && b.subscriptionStatus !== "canceled")
      return { error: "Manage this subscription through Paddle." };
    const from = onTrial(b) ? "trial" : b.plan;
    if (previous !== from) return { error: "This plan changed. Refresh before editing." };
    if (plan === from) return { error: "Choose a different plan." };
    await tx
      .update(businesses)
      .set({ plan, ...(from === "trial" ? { trialEndsAt: sql`now()` } : {}) })
      .where(eq(businesses.id, id));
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
