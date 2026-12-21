import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "@/db/create";
import { businesses, messageJobs, sessions, supportNotes } from "@/db/schema";
import { onTrial } from "@/lib/access";
import { recordEvent } from "../activity";

type Change = {
  id: string;
  slug: string;
  suspend: boolean;
  reason: string;
  staffId: string | null;
};

// Authorization belongs to the staff action. Share the booking lock with writes
// in flight, then commit the status, owner sign-out and audit record together.
export async function changeSuspension(tx: Tx, { id, slug, suspend, reason, staffId }: Change) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${id}))`);
  const [b] = await tx.select().from(businesses).where(eq(businesses.id, id)).for("update");
  if (!b || b.slug !== slug || Boolean(b.suspendedAt) === suspend)
    return { error: "The workspace changed. Refresh and review its status." };
  if (b.ownerId === staffId) return { error: "You cannot change access to your own workspace." };
  const now = new Date();
  const endTrial = suspend && onTrial(b, now.getTime());
  await tx.update(businesses).set({
    suspendedAt: suspend ? now : null,
    ...(endTrial && { trialEndsAt: now, trialEndingEmailFor: now, trialEndedEmailFor: now }),
  }).where(eq(businesses.id, id));
  if (suspend) {
    await tx.update(messageJobs).set({ status: "skipped", reason: "workspace_suspended", updatedAt: now })
      .where(and(eq(messageJobs.businessId, id), inArray(messageJobs.status, ["pending", "failed"])));
  }
  // Clear stale sessions on restoration too.
  await tx.delete(sessions).where(eq(sessions.userId, b.ownerId));
  const action = suspend ? "suspended" : "restored";
  await tx.insert(supportNotes).values({ businessId: id, authorId: staffId, body: `Workspace ${action}. ${reason}` });
  await recordEvent({
    key: `workspace.${action}`, category: "security", businessId: id,
    actor: staffId ? { type: "staff", id: staffId } : { type: "system" },
    channel: staffId ? "web" : "cli", target: { type: "workspace", id },
    result: "ok", metadata: { trial_ended: endTrial },
  }, tx);
  return { ok: `Workspace ${action}.` };
}
