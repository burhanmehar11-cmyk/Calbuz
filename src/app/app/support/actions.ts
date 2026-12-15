"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { requireBusiness } from "@/server/auth";
import { createTicket, replyAsUser, setTicketStatus, SupportError } from "@/server/support";

export type SupportState = { error?: string; ok?: string } | undefined;
const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");

export async function openTicket(_: SupportState, fd: FormData): Promise<SupportState> {
  const { user, business } = await requireBusiness();
  let id: string;
  try {
    const t = await createTicket(user, business.id, { subject: str(fd, "subject"), category: str(fd, "category"), body: str(fd, "body") });
    id = t.id;
  } catch (err) {
    if (err instanceof SupportError) return { error: err.message };
    throw err;
  }
  redirect(`/app/support/${id}?sent=1`);
}

export async function replyTicket(_: SupportState, fd: FormData): Promise<SupportState> {
  const { user } = await requireBusiness();
  try {
    await replyAsUser(user.id, str(fd, "id"), str(fd, "body"));
  } catch (err) {
    if (err instanceof SupportError) return { error: err.message };
    throw err;
  }
  refresh();
  return { ok: "Sent. We'll email you when we reply." };
}

export async function closeTicket(id: string, reopen: boolean): Promise<void> {
  const { user } = await requireBusiness();
  await setTicketStatus(id, reopen ? "open" : "closed", user.id);
  refresh();
}
