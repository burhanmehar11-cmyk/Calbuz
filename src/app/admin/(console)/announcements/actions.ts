"use server";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { announcementByKey } from "@/lib/announcements";
import { requireStaffAction } from "@/server/staff";
import { deliverAnnouncement, MAX_DIRECT, parseRecipients, retryFailed, sendAnnouncementTo } from "@/server/announcements";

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

/** Sends one announcement to the addresses typed in, each as a separate email. */
export async function sendAnnouncementDirect(_: unknown, fd: FormData) {
  const ctx = await requireStaffAction("settings.manage", "admin.announcements.send_direct");
  const a = announcementByKey(String(fd.get("key") ?? ""));
  if (!a) return { error: "Unknown announcement." };
  const { list, invalid } = parseRecipients(String(fd.get("recipients") ?? "").slice(0, 20_000));
  if (invalid.length) return { error: `Not an email address: ${invalid.slice(0, 3).join(", ")}${invalid.length > 3 ? "…" : ""}` };
  if (!list.length) return { error: "Add at least one email address." };
  if (list.length > MAX_DIRECT) return { error: `Up to ${MAX_DIRECT} addresses at a time. You added ${list.length}.` };
  const r = await sendAnnouncementTo(a, list, ctx.user.id);
  revalidatePath("/admin/announcements");
  const parts = [
    `Sent to ${r.sent.length} ${r.sent.length === 1 ? "address" : "addresses"}, each as its own email.`,
    r.unsubscribed.length ? `Skipped (unsubscribed from product news): ${r.unsubscribed.join(", ")}.` : null,
    r.failed.length ? `Failed: ${r.failed.join(", ")}.` : null,
  ].filter(Boolean);
  return r.failed.length && !r.sent.length ? { error: parts.join(" ") } : { ok: parts.join(" ") };
}
