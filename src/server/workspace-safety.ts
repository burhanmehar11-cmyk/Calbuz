import "server-only";
import { after } from "next/server";
import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents } from "@/db/schema";
import { assessIdentity, type SafetyField } from "@/lib/workspace-safety";
import { recordEvent, recordEventSafe } from "./activity";
import { emailShell } from "@/lib/email-shell";
import { siteUrl } from "@/lib/seo";
import { parseAdminEmails } from "@/lib/staff-roles";
import { sendMail } from "./email";
import { helloFrom } from "./platform-email";

type Principal = { ownerId: string; id?: string };

export async function screenIdentity({ ownerId, id }: Principal, field: SafetyField, ...values: string[]) {
  const flag = assessIdentity(field, values);
  if (!flag) return;
  const key = "security.identity_flagged";
  const evt = {
    key, category: "security", businessId: id, channel: "web", actor: { type: "user", id: ownerId },
    target: id ? { type: "workspace", id } : { type: "user", id: ownerId },
    reasonCode: flag.reason, metadata: { field, blocked: flag.block },
    result: flag.block ? "denied" : "pending",
  } as const;
  // Record every attempt, but group repeat alerts from the same account.
  const notify = await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"safety:" + ownerId}))`);
    const [prior] = await tx.select({ id: activityEvents.id }).from(activityEvents).where(and(
      eq(activityEvents.key, key), eq(activityEvents.actorId, ownerId), eq(activityEvents.reasonCode, flag.reason),
      eq(activityEvents.result, evt.result), gte(activityEvents.occurredAt, new Date(Date.now() - 900000)),
    )).limit(1);
    await recordEvent(evt, tx);
    return !prior;
  });
  if (notify) after(async () => {
    const recipients = [...parseAdminEmails(process.env.ADMIN_EMAILS)];
    const url = siteUrl(id ? `/admin/customers/${id}` : `/admin/customers/users/${ownerId}`);
    const heading = flag.block ? "Suspicious booking details blocked" : "Account details need review";
    const body = emailShell({
      origin: siteUrl("/"), heading,
      paragraphs: ["Review the account in CalBuz before taking action. This automated check can flag legitimate names."],
      rows: [["Area", field], ["Signal", flag.reason.replaceAll("_", " ")], ["Action", flag.block ? "Change blocked" : "Flagged for review"]],
      button: { label: "Review in CalBuz", url }, footer: "CalBuz security alert for platform owners.",
    });
    try {
      if (!recipients.length || !process.env.SMTP_URL) throw Error();
      await sendMail({ from: helloFrom(), to: recipients.join(", "), subject: heading, ...body });
    } catch {
      await recordEventSafe({ ...evt, key: "security.alert_failed", result: "failed", actor: { type: "system" } });
      console.error("CalBuz security alert delivery failed.");
    }
  });
  if (!flag.block) return undefined;
  return {
    error: field === "invoice"
      ? "Please leave out prompts to verify an account, sign in or open a document. Contact support if you need a review."
      : "Use a name and booking link that identify your service. Remove third-party branding or document, invoice and account prompts. Contact support if you need a review.",
  };
}
