"use server";

import { refresh } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { integrationConnections, staff } from "@/db/schema";
import { recordEventSafe } from "@/server/activity";
import { requireBusiness } from "@/server/auth";
import { revoke } from "@/server/integrations/oauth";

const settingsSchema = z.object({
  id: z.uuid(),
  staffId: z.union([z.literal(""), z.uuid()]).optional(),
  checkConflicts: z.literal("on").optional(),
  addEvents: z.literal("on").optional(),
});

/** Whose calendar it is, and whether it blocks slots and gets bookings. */
export async function saveConnection(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const { business } = await requireBusiness();
  const parsed = settingsSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: "Something in the form isn't valid." };
  const d = parsed.data;
  if (d.staffId) {
    const person = await db.query.staff.findFirst({ where: and(eq(staff.id, d.staffId), eq(staff.businessId, business.id)) });
    if (!person) return { error: "Pick someone from your team." };
  }
  const changed = await db
    .update(integrationConnections)
    .set({
      staffId: d.staffId || null,
      settings: { checkConflicts: d.checkConflicts === "on", addEvents: d.addEvents === "on" },
      updatedAt: new Date(),
    })
    .where(and(eq(integrationConnections.id, d.id), eq(integrationConnections.businessId, business.id)))
    .returning({ id: integrationConnections.id });
  if (!changed.length) return { error: "That connection is gone." };
  refresh();
  return { ok: "Saved." };
}

export async function disconnect(id: string): Promise<void> {
  const { business } = await requireBusiness();
  const conn = await db.query.integrationConnections.findFirst({
    where: and(eq(integrationConnections.id, id), eq(integrationConnections.businessId, business.id)),
  });
  if (!conn) return;
  await revoke(conn);
  await db.delete(integrationConnections).where(eq(integrationConnections.id, conn.id));
  await recordEventSafe({
    key: "integration.disconnected",
    category: "customer",
    businessId: business.id,
    actor: { type: "user", id: business.ownerId },
    target: { type: "integration", id: conn.id },
    channel: "web",
    result: "ok",
    metadata: { provider: conn.provider },
  });
  refresh();
}
