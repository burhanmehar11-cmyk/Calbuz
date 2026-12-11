"use server";

import { redirect } from "next/navigation";
import { looksLikeEmail } from "@/lib/mask";
import { roleCan } from "@/lib/staff-roles";
import { recordEvent } from "@/server/activity";
import { resolveSearch, userIdByEmail } from "@/server/admin/queries";
import { requireStaffAction } from "@/server/staff";

/**
 * Universal search. A POST, so an email typed here never lands in a URL,
 * browser history or analytics. Email lookups need customers.reveal-level
 * trust (support and owner) and are audited.
 */
export async function adminSearch(fd: FormData): Promise<void> {
  const ctx = await requireStaffAction("customers.view", "admin.search");
  const q = String(fd.get("q") ?? "").trim().slice(0, 120);
  if (!q) redirect("/admin/customers");

  if (looksLikeEmail(q)) {
    if (!roleCan(ctx.staff.role, "customers.reveal")) redirect("/admin/customers?notice=email_search_not_allowed");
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
    redirect(id ? `/admin/customers/users/${id}` : "/admin/customers?notice=no_match");
  }

  const target = await resolveSearch(q);
  redirect(target ?? `/admin/customers?q=${encodeURIComponent(q)}`);
}
