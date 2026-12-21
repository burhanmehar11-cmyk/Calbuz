// Temporary production release step. No HTTP endpoint or customer identifiers in source.
import nodemailer from "nodemailer";
import { and, desc, eq, sql } from "drizzle-orm";
import { createDb } from "../src/db/create";
import { resolveDatabaseUrl } from "../src/db/url";
import { businesses, users, activityEvents } from "../src/db/schema";
import { recordEvent } from "../src/server/activity";
import { sha256 } from "../src/lib/password";

async function run() {
  if (process.env.VERCEL_ENV !== "production") return;
  const url = resolveDatabaseUrl();
  if (!url) throw Error();
  const conn = createDb(url, 1);
  try {
    const recipient = await conn.db.transaction(async tx => {
      const [target] = await tx.select({ b: businesses, email: users.email, google: users.googleId })
        .from(businesses).innerJoin(users, eq(users.id, businesses.ownerId))
        .where(sql`encode(sha256(convert_to(${businesses.id}::text, 'UTF8')), 'hex') = ${"c102d4457620119e284e7af72f3a2cb2cb952b47f04565051c3d242a235c7f3a"}`);
      if (!target || !target.google) throw Error();
      const { b, email } = target;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${b.id}))`);
      const [locked] = await tx.select({ slug: businesses.slug, name: businesses.name, owner: users.email, suspended: businesses.suspendedAt })
        .from(businesses).innerJoin(users, eq(users.id, businesses.ownerId)).where(eq(businesses.id, b.id)).for("update");
      if (locked.owner !== email || sha256([email.toLowerCase(), locked.slug, locked.name].join("|")) !== "0c23f06c19a6ac7086770b609ffe092ab1af8e3a26220f63abaab9dab041dec5") throw Error();
      if (!locked.suspended || !process.env.SMTP_URL) throw Error();
      const [previous] = await tx.select({ result: activityEvents.result }).from(activityEvents)
        .where(and(eq(activityEvents.businessId, b.id), eq(activityEvents.key, "security.suspension_notice")))
        .orderBy(desc(activityEvents.receivedAt)).limit(1);
      if (previous?.result === "ok") return null;
      if (previous) throw Error(); // Ambiguous mail result requires manual review. Never resend.
      await recordEvent({ key: "security.suspension_notice", businessId: b.id, category: "security",
        channel: "cli", result: "pending", actor: { type: "system" } }, tx);
      return { email, id: b.id };
    });
    if (!recipient) return;
    const from = process.env.HELLO_FROM?.trim() || "CalBuz <hello@calbuz.com>";
    const transport = nodemailer.createTransport(process.env.SMTP_URL!);
    const event = { key: "security.suspension_notice", category: "security", actor: { type: "system" },
      channel: "cli", businessId: recipient.id } as const;
    try {
      const info = await transport.sendMail({
        from, to: recipient.email, replyTo: from,
        subject: "Your CalBuz workspace is suspended pending review",
        text: `Hello,

We have temporarily suspended your CalBuz workspace and ended its Pro trial. Your booking page is offline, sign-in is disabled, and the workspace cannot send booking emails.

The workspace title reads “You have received an important shared document.” The booking address also references Adobe. Together, these details could lead visitors to believe they are opening a document from Adobe.

Please reply to this email within 24 hours to explain what appointments you offer, how you use CalBuz, and whether you are authorized to represent Adobe. Please include a proposed workspace name and booking address that clearly identify your service, and describe any misleading content or links that need to be removed. We can review the changes with you by email while access is suspended.

If you did not make these changes, please tell us immediately. Do not send passwords, verification codes or identity documents.

The workspace will remain suspended pending review.

CalBuz Trust & Safety`,
      });
      if (info.accepted.length !== 1 || info.rejected.length || !/^250\b/.test(info.response)) throw Error();
    } catch {
      await recordEvent({ ...event, result: "failed" }, conn.db);
      throw Error();
    }
    await recordEvent({ ...event, result: "ok" }, conn.db);
  } finally { await conn.sql.end(); }
}
run().catch(() => { console.error("Suspension notice could not be verified."); process.exitCode = 1; });
