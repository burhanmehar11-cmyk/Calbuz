import "server-only";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { businesses, sessions } from "@/db/schema";
import { recordEvent } from "./activity";

export const trialExpiry = sql`now() + interval '336 hours'`;

export async function beginTrial(userId: string, sessionId: string) {
  return db.transaction(async (tx) => {
    // Use the same workspace selection as requireBusiness, even for older accounts.
    const workspace = await tx.query.businesses.findFirst({
      where: eq(businesses.ownerId, userId),
      orderBy: asc(businesses.createdAt),
      columns: { id: true },
    });
    if (!workspace) {
      await tx
        .update(sessions)
        .set({ trialRequested: true })
        .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)));
      return "/onboarding";
    }
    const [started] = await tx
      .update(businesses)
      .set({ trialEndsAt: trialExpiry })
      .where(
        and(
          eq(businesses.id, workspace.id),
          eq(businesses.ownerId, userId),
          eq(businesses.plan, "free"),
          isNull(businesses.paddleSubscriptionId),
          isNull(businesses.trialEndsAt),
        ),
      )
      .returning({ id: businesses.id });
    if (started)
      await recordEvent(
        {
          key: "billing.trial_started",
          category: "billing",
          actor: { type: "user", id: userId },
          businessId: started.id,
          channel: "web",
          result: "ok",
        },
        tx,
      );
    return "/app/settings/billing";
  });
}
