"use server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { requireStaffAction } from "@/server/staff";
import { userIdByEmail } from "@/server/admin/queries";
import { recordEvent } from "@/server/activity";

export async function searchPlans(fd: FormData) {
  const ctx = await requireStaffAction("plans.edit", "admin.plans.search");
  const q = String(fd.get("q") ?? "")
    .trim()
    .slice(0, 254);
  if (q.includes("@")) {
    const user = await userIdByEmail(q);
    const b =
      user && (await db.query.businesses.findFirst({ where: eq(businesses.ownerId, user), columns: { id: true } }));
    await recordEvent({
      key: "staff.email_lookup",
      category: "staff",
      actor: { type: "staff", id: ctx.user.id },
      target: user ? { type: "user", id: user } : null,
      channel: "web",
      result: b ? "ok" : "skipped",
    });
    redirect(b ? `/admin/customers/${b.id}?tab=plan` : "/admin/plans?notice=missing");
  }
  redirect("/admin/plans?" + new URLSearchParams({ q, filter: String(fd.get("filter") ?? "") }));
}
