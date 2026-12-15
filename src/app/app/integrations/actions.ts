"use server";

import { enabledConnections, hasPro, hasTeam } from "@/lib/access";
import { refresh } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { integrationConnections, staff } from "@/db/schema";
import { recordEventSafe } from "@/server/activity";
import { requireBusiness } from "@/server/auth";
import { revoke } from "@/server/integrations/oauth";
import { addMethod, removeMethod } from "@/server/payments/manual";
import { completeSignup, refreshTemplateStatus, unsubscribeWhatsApp } from "@/server/whatsapp-connect";
import { connectKeyedApp, type KeyedApp } from "@/server/integrations/apps";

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
  const accounts = await db.select().from(integrationConnections).where(eq(integrationConnections.businessId, business.id));
  if (!enabledConnections(business, accounts).some((c) => c.id === d.id)) return { error: "This connection is paused on your plan." };
  if (d.staffId) {
    if (!hasTeam(business)) return { error: "Staff calendars require Team." };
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
  if (conn.provider === "whatsapp") await unsubscribeWhatsApp(conn);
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

/* ---------- The business's own payment methods ---------- */

export async function addPaymentMethod(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return { error: "Payments require Pro." };
  const str = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  const result = await addMethod(business.id, { kind: str("kind"), label: str("label"), value: str("value"), accountName: str("accountName") });
  if (result.error) return { error: result.error };
  await recordEventSafe({
    key: "payment_method.added",
    category: "customer",
    businessId: business.id,
    actor: { type: "user", id: business.ownerId },
    channel: "web",
    result: "ok",
    metadata: { kind: str("kind") },
  });
  refresh();
  return { ok: "Added. Clients see it on their booking page." };
}

export async function removePaymentMethod(id: string): Promise<void> {
  const { business } = await requireBusiness();
  if (!z.uuid().safeParse(id).success) return;
  await removeMethod(business.id, id);
  refresh();
}

/* ---------- The business's own WhatsApp number (Embedded Signup) ---------- */

const waSchema = z.object({ code: z.string().min(1).max(2000), wabaId: z.string().regex(/^\d{5,25}$/), phoneNumberId: z.string().regex(/^\d{5,25}$/) });

export async function connectWhatsApp(input: { code: string; wabaId: string; phoneNumberId: string }): Promise<{ error?: string; ok?: string }> {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return { error: "Automatic WhatsApp messages from your own number need Pro or Team." };
  const parsed = waSchema.safeParse(input);
  if (!parsed.success) return { error: "Meta didn't send back the account details. Please try again." };
  const result = await completeSignup(business, parsed.data);
  if (result.ok) refresh();
  return result;
}

export async function refreshWhatsApp(): Promise<void> {
  const { business } = await requireBusiness();
  await refreshTemplateStatus(business.id);
  refresh();
}

/* ---------- Apps connected with a pasted URL or key ---------- */

export async function connectApp(app: KeyedApp, _: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return { error: "This integration needs Pro or Team." };
  if (app !== "team_chat" && app !== "hubspot" && app !== "mailchimp") return { error: "Unknown app." };
  const str = (k: string) => (typeof fd.get(k) === "string" ? String(fd.get(k)).slice(0, 2000) : "");
  const result = await connectKeyedApp(business.id, app, { url: str("url"), token: str("token"), listId: str("listId") });
  if (result.ok) {
    await recordEventSafe({
      key: "integration.connected",
      category: "customer",
      businessId: business.id,
      actor: { type: "user", id: business.ownerId },
      channel: "web",
      result: "ok",
      metadata: { provider: app },
    });
    refresh();
  }
  return result;
}
