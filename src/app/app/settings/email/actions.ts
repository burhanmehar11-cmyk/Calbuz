"use server";
import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { hasTeam } from "@/lib/access";
import { recordEventSafe } from "@/server/activity";
import { requireBusiness } from "@/server/auth";
import { checkSenderDomain, senderDomain, SenderError, senderReady, startSenderDomain } from "@/server/sender";

export type SenderState = { error?: string; ok?: string } | undefined;

const schema = z.object({ name: z.string().trim().min(2, "Enter the name clients see.").max(60), email: z.email("Enter a valid email address.").max(200) });

export async function saveSender(_: SenderState, fd: FormData): Promise<SenderState> {
  const { user, business } = await requireBusiness();
  if (!hasTeam(business)) return { error: "Your own sender address is on the Team plan." };
  if (!senderReady()) return { error: "Custom sender addresses aren't switched on yet. Contact support." };
  const input = schema.safeParse({ name: fd.get("name"), email: String(fd.get("email") ?? "").trim().toLowerCase() });
  if (!input.success) return { error: input.error.issues[0].message };
  const d = senderDomain(input.data.email);
  if ("error" in d) return { error: d.error };
  try {
    const sameDomain = business.senderEmail?.split("@")[1] === d.domain;
    const dns = await startSenderDomain(d.domain);
    await db.update(businesses).set({
      senderName: input.data.name,
      senderEmail: input.data.email,
      senderDns: dns,
      // A new address on an already verified domain stays verified; a new domain needs its records.
      senderVerifiedAt: sameDomain ? business.senderVerifiedAt : null,
    }).where(eq(businesses.id, business.id));
  } catch (e) {
    if (e instanceof SenderError) return { error: e.message };
    throw e;
  }
  await recordEventSafe({ key: "sender.saved", category: "messaging", businessId: business.id, actor: { type: "user", id: user.id }, channel: "web", result: "ok", metadata: { domain: d.domain } });
  refresh();
  return { ok: "Saved. Add the DNS records below, then check them." };
}

export async function checkSender(_: SenderState): Promise<SenderState> {
  const { user, business } = await requireBusiness();
  if (!hasTeam(business) || !business.senderEmail) return { error: "Add a sender address first." };
  const d = senderDomain(business.senderEmail);
  if ("error" in d) return { error: d.error };
  try {
    const r = await checkSenderDomain(d.domain, business.senderEmail, business.senderName || business.name);
    await db.update(businesses).set({ senderDns: r.records, senderVerifiedAt: r.verified ? new Date() : null }).where(eq(businesses.id, business.id));
    await recordEventSafe({ key: r.verified ? "sender.verified" : "sender.check_failed", category: "messaging", businessId: business.id, actor: { type: "user", id: user.id }, channel: "web", result: r.verified ? "ok" : "pending", metadata: { domain: d.domain } });
    refresh();
    return r.verified
      ? { ok: `Verified. Client emails now come from ${business.senderEmail}.` }
      : { error: "Not all records are found yet. DNS changes can take up to a few hours; check again later." };
  } catch (e) {
    if (e instanceof SenderError) return { error: e.message };
    throw e;
  }
}

export async function removeSender() {
  const { business } = await requireBusiness();
  await db.update(businesses).set({ senderEmail: null, senderName: null, senderDns: null, senderVerifiedAt: null }).where(eq(businesses.id, business.id));
  refresh();
}
