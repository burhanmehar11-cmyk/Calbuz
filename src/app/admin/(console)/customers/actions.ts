"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses, supportNotes, users } from "@/db/schema";
import { looksLikeEmail } from "@/lib/mask";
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

export type RevealState = { email?: string; error?: string } | undefined;

const revealSchema = z.object({
  userId: z.uuid(),
  reason: z.string().trim().min(8, "Give a reason of at least 8 characters, such as a case number.").max(200),
});

/**
 * Shows one owner's full email to support staff, once, with a reason that is
 * recorded (the reason's length, never its text, goes into the event metadata;
 * the text goes into a support note on the workspace when there is one).
 */
export async function revealOwnerEmail(_: RevealState, fd: FormData): Promise<RevealState> {
  const ctx = await requireStaffAction("customers.reveal", "admin.customers.reveal");
  const parsed = revealSchema.safeParse({ userId: fd.get("userId"), reason: fd.get("reason") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const user = await db.query.users.findFirst({ where: eq(users.id, parsed.data.userId), columns: { id: true, email: true } });
  if (!user) return { error: "Account not found." };
  const business = await db.query.businesses.findFirst({ where: eq(businesses.ownerId, user.id), columns: { id: true } });
  await db.transaction(async (tx) => {
    await recordEvent(
      {
        key: "staff.reveal",
        category: "staff",
        businessId: business?.id ?? null,
        actor: { type: "staff", id: ctx.user.id },
        target: { type: "user", id: user.id },
        channel: "web",
        result: "ok",
        reasonCode: "support_reason_given",
        metadata: { field: "owner_contact" },
      },
      tx,
    );
    if (business) {
      await tx.insert(supportNotes).values({
        businessId: business.id,
        authorId: ctx.user.id,
        body: `Revealed the owner's email. Reason: ${parsed.data.reason}`,
      });
    }
  });
  return { email: user.email };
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
