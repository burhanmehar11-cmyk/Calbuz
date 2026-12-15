"use server";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { announcementByKey } from "@/lib/announcements";
import { requireStaffAction } from "@/server/staff";
import { deliverAnnouncement, retryFailed } from "@/server/announcements";

export async function sendAnnouncement(_: unknown, fd: FormData) {
  const ctx = await requireStaffAction("settings.manage", "admin.announcements.send");
  const a = announcementByKey(String(fd.get("key") ?? ""));
  if (!a) return { error: "Unknown announcement." };
  if (fd.get("confirm") !== "on") return { error: "Tick the box to confirm." };
  if (fd.get("retry") === "1") await retryFailed(a.key);
  // Runs after the response, so the page answers at once; reload to watch the counts.
  after(() => deliverAnnouncement(a, { staffId: ctx.user.id }).catch((err) => console.error("[announcements]", err)));
  revalidatePath("/admin/announcements");
  return { ok: "Sending started. Reload this page to follow the progress; if it stops before everyone is reached, press Send again to continue." };
}
