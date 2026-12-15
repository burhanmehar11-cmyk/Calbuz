"use server";

import { refresh } from "next/cache";
import { requireStaffAction } from "@/server/staff";
import { replyAsStaff, setTicketStatus, SupportError } from "@/server/support";

export type StaffReplyState = { error?: string; ok?: string } | undefined;

export async function staffReply(_: StaffReplyState, fd: FormData): Promise<StaffReplyState> {
  const ctx = await requireStaffAction("support.reply", "admin.support.reply");
  try {
    await replyAsStaff(ctx.user.id, String(fd.get("id") ?? ""), String(fd.get("body") ?? ""), fd.get("close") === "on");
  } catch (err) {
    if (err instanceof SupportError) return { error: err.message };
    throw err;
  }
  refresh();
  return { ok: "Reply sent. The customer was emailed." };
}

export async function staffSetStatus(id: string, status: "open" | "closed"): Promise<void> {
  await requireStaffAction("support.reply", "admin.support.status");
  await setTicketStatus(id, status);
  refresh();
}
