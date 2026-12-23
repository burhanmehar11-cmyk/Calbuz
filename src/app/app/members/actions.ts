"use server";
import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { members } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { recordEventSafe } from "@/server/activity";
import { requireBusiness } from "@/server/auth";
import { MEMBER_LIMIT, memberCount, upsertMember } from "@/server/members";

export type MemberState = { error?: string; ok?: string } | undefined;

const addSchema = z.object({
  name: z.string().trim().min(1, "Enter the member's name.").max(120),
  email: z.email("Enter a valid email.").max(200),
  externalId: z.string().trim().max(120).optional(),
});

export async function addMember(_: MemberState, fd: FormData): Promise<MemberState> {
  const { user, business } = await requireBusiness();
  if (!hasPro(business)) return { error: "Members require Pro." };
  const input = addSchema.safeParse({ name: fd.get("name"), email: String(fd.get("email") ?? "").trim(), externalId: fd.get("externalId") || undefined });
  if (!input.success) return { error: input.error.issues[0].message };
  if ((await memberCount(business.id)) >= MEMBER_LIMIT) return { error: "You have the most members one workspace holds." };
  const m = await upsertMember(business.id, { ...input.data, active: true });
  await recordEventSafe({
    key: "member.saved", category: "customer", businessId: business.id, actor: { type: "user", id: user.id },
    target: { type: "member", id: m.id }, channel: "web", result: "ok",
  });
  refresh();
  return { ok: `${m.name} is a member. Copy their link from the list.` };
}

export async function setMemberActive(fd: FormData) {
  const { business } = await requireBusiness();
  const id = String(fd.get("id") ?? "");
  if (!z.uuid().safeParse(id).success) return;
  await db.update(members).set({ active: fd.get("active") === "1", updatedAt: new Date() })
    .where(and(eq(members.id, id), eq(members.businessId, business.id)));
  refresh();
}

export async function removeMember(fd: FormData) {
  const { business } = await requireBusiness();
  const id = String(fd.get("id") ?? "");
  if (!z.uuid().safeParse(id).success) return;
  await db.delete(members).where(and(eq(members.id, id), eq(members.businessId, business.id)));
  refresh();
}
