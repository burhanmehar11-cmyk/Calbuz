"use server";

import { changeSuspension } from "@/server/admin/suspension";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses, supportNotes } from "@/db/schema";
import { looksLikeEmail } from "@/lib/mask";
import { STAFF_LIMIT } from "@/lib/access";
import { roleCan } from "@/lib/staff-roles";
import { recordEvent } from "@/server/activity";
import { userIdByEmail } from "@/server/admin/queries";
import { requireStaffAction } from "@/server/staff";

/** List search. Emails resolve to the user page by POST; anything else filters the list. */
export async function customerSearch(fd: FormData): Promise<void> {
  const ctx = await requireStaffAction("customers.view", "admin.customers.search");
  const tab = fd.get("tab") === "users" ? "users" : "workspaces";
  const q = String(fd.get("q") ?? "").trim().slice(0, 120);
  if (looksLikeEmail(q)) {
    if (!roleCan(ctx.staff.role, "customers.reveal")) redirect(`/admin/customers?tab=${tab}&notice=email_search_not_allowed`);
    const id = await userIdByEmail(q);
    await recordEvent({
      key: "staff.email_lookup",
      category: "staff",
      actor: { type: "staff", id: ctx.user.id },
      target: id ? { type: "user", id } : null,
      channel: "web",
      result: id ? "ok" : "skipped",
      reasonCode: id ? null : "no_match",
    });
    redirect(id ? `/admin/customers/users/${id}` : `/admin/customers?tab=${tab}&notice=no_match`);
  }
  redirect(`/admin/customers?tab=${tab}${q ? `&q=${encodeURIComponent(q)}` : ""}`);
}

const noteSchema = z.object({
  businessId: z.uuid(),
  body: z.string().trim().min(2, "Write a note first.").max(2000),
});

export type NoteState = { error?: string; ok?: string } | undefined;

export async function addSupportNote(_: NoteState, fd: FormData): Promise<NoteState> {
  const ctx = await requireStaffAction("notes.write", "admin.customers.note");
  const parsed = noteSchema.safeParse({ businessId: fd.get("businessId"), body: fd.get("body") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const exists = await db.query.businesses.findFirst({ where: eq(businesses.id, parsed.data.businessId), columns: { id: true } });
  if (!exists) return { error: "Workspace not found." };
  await db.transaction(async (tx) => {
    const [note] = await tx
      .insert(supportNotes)
      .values({ businessId: parsed.data.businessId, authorId: ctx.user.id, body: parsed.data.body })
      .returning({ id: supportNotes.id });
    await recordEvent(
      {
        key: "support.note_added",
        category: "staff",
        businessId: parsed.data.businessId,
        actor: { type: "staff", id: ctx.user.id },
        target: { type: "support_note", id: note.id },
        channel: "web",
        result: "ok",
        metadata: { length: parsed.data.body.length },
      },
      tx,
    );
  });
  refresh();
  return { ok: "Note saved." };
}

export async function moderateWorkspace(_: NoteState, fd: FormData): Promise<NoteState> {
  const ctx = await requireStaffAction("customers.suspend", "admin.workspace.moderate");
  const input = z.object({
    id: z.uuid(), slug: z.string().min(1).max(48), action: z.enum(["suspend", "restore"]),
    reason: z.string().trim().min(5).max(500), confirm: z.literal("yes"),
  }).safeParse(Object.fromEntries(fd));
  if (!input.success) return { error: "Enter a reason (5–500 characters) and confirm the change." };
  const { id, slug, action, reason } = input.data;
  const result = await db.transaction(tx => changeSuspension(tx, {
    id, slug, staffId: ctx.user.id, suspend: action === "suspend", reason,
  }));
  if (result.ok) refresh();
  return result;
}

/** Raises (or resets) how many active staff one workspace may have. */
export async function setStaffLimit(_: NoteState, fd: FormData): Promise<NoteState> {
  const ctx = await requireStaffAction("plans.edit", "admin.workspace.staff_limit");
  const input = z.object({
    id: z.uuid(),
    limit: z.union([z.literal(""), z.coerce.number().int().min(1).max(200)]),
    limitReason: z.string().trim().min(4).max(200),
  }).safeParse(Object.fromEntries(fd));
  if (!input.success) return { error: "Enter 1–200 staff (or leave it empty for the standard limit) and a reason." };
  const { id, limitReason: reason } = input.data;
  const limit = input.data.limit === "" ? null : input.data.limit;
  await db.transaction(async (tx) => {
    await tx.update(businesses).set({ staffLimit: limit }).where(eq(businesses.id, id));
    await tx.insert(supportNotes).values({ businessId: id, authorId: ctx.user.id, body: `Set the staff limit to ${limit ?? `the standard ${STAFF_LIMIT}`}. ${reason}` });
    await recordEvent({
      key: "staff.staff_limit_changed", category: "staff", businessId: id, actor: { type: "staff", id: ctx.user.id },
      channel: "web", target: { type: "workspace", id }, result: "ok", metadata: { limit },
    }, tx);
  });
  refresh();
  return { ok: `Staff limit is now ${limit ?? `the standard ${STAFF_LIMIT}`}.` };
}
