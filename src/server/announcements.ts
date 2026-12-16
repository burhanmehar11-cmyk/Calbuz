import "server-only";
import { and, count, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { announcementDeliveries, businesses, users } from "@/db/schema";
import type { Announcement } from "@/lib/announcements";
import { emailShell } from "@/lib/email-shell";
import { recordEventSafe } from "./activity";
import { sendMail } from "./email";
import { appUrl } from "./messages";
import { notify } from "./notifications";
import { helloAddress, helloFrom } from "./platform-email";

export const unsubscribeUrl = (token: string) => appUrl(`/unsubscribe/${token}`);

export function announcementEmail(a: Announcement, name: string, token: string) {
  const first = name.split(/\s+/)[0] || name;
  return emailShell({
    origin: appUrl(),
    preheader: a.paragraphs[0]?.slice(0, 140),
    badge: { label: a.badge ?? "Product update", tone: "info" },
    heading: `${a.heading}, ${first}`,
    paragraphs: a.paragraphs,
    sections: a.sections?.map((s) => ({ title: s.title, body: s.body, button: { label: s.button.label, url: appUrl(s.button.path) } })),
    button: a.button ? { label: a.button.label, url: appUrl(a.button.path) } : null,
    footer: "You're getting this because you have a CalBuz account. Booking and account emails aren't affected by unsubscribing.",
    unsubscribeUrl: unsubscribeUrl(token),
  });
}

export async function announcementStats(key: string) {
  const [[all], [optedOut], [done]] = await Promise.all([
    db.select({ n: count() }).from(users),
    db.select({ n: count() }).from(users).where(eq(users.productEmails, false)),
    db
      .select({ n: count(), emailed: count(announcementDeliveries.emailedAt), failed: sql<number>`count(*) filter (where ${announcementDeliveries.skipped} is not null and ${announcementDeliveries.skipped} <> 'opted_out')`.mapWith(Number) })
      .from(announcementDeliveries)
      .where(eq(announcementDeliveries.announcementKey, key)),
  ]);
  return { users: all.n, optedOut: optedOut.n, delivered: done.n, emailed: done.emailed, failed: done.failed, remaining: Math.max(0, all.n - done.n) };
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Sends one announcement to every account that hasn't had it: a bell notification
 * for each of their workspaces, and an email unless they opted out. Each account is
 * claimed first, so running it twice (or at the same time) never repeats anyone.
 * Stops after `budgetMs`; run it again to continue.
 */
export async function deliverAnnouncement(a: Announcement, opts: { budgetMs?: number; gapMs?: number; staffId?: string } = {}) {
  const until = Date.now() + (opts.budgetMs ?? 240_000);
  let emailed = 0, notified = 0, failed = 0;
  while (Date.now() < until) {
    const batch = await db
      .select({ id: users.id, email: users.email, name: users.name, productEmails: users.productEmails, token: users.emailToken })
      .from(users)
      .leftJoin(announcementDeliveries, and(eq(announcementDeliveries.userId, users.id), eq(announcementDeliveries.announcementKey, a.key)))
      .where(isNull(announcementDeliveries.userId))
      .orderBy(users.createdAt)
      .limit(25);
    if (batch.length === 0) break;
    for (const u of batch) {
      if (Date.now() >= until) break;
      const [claimed] = await db
        .insert(announcementDeliveries)
        .values({ announcementKey: a.key, userId: u.id, skipped: u.productEmails ? null : "opted_out" })
        .onConflictDoNothing()
        .returning({ userId: announcementDeliveries.userId });
      if (!claimed) continue;

      const owned = await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.ownerId, u.id));
      for (const b of owned) {
        await notify({ businessId: b.id, kind: "announcement", ...a.notification });
        notified++;
      }
      if (!u.productEmails) continue;
      try {
        const { html, text } = announcementEmail(a, u.name, u.token);
        await sendMail({
          from: helloFrom(),
          replyTo: helloAddress(),
          to: u.email,
          subject: a.subject,
          html,
          text,
          unsubscribe: { url: unsubscribeUrl(u.token), post: appUrl(`/api/unsubscribe?t=${u.token}`) },
        });
        await db
          .update(announcementDeliveries)
          .set({ emailedAt: new Date() })
          .where(and(eq(announcementDeliveries.announcementKey, a.key), eq(announcementDeliveries.userId, u.id)));
        emailed++;
      } catch (err) {
        failed++;
        await db
          .update(announcementDeliveries)
          .set({ skipped: String((err as Error)?.message ?? err).slice(0, 200) })
          .where(and(eq(announcementDeliveries.announcementKey, a.key), eq(announcementDeliveries.userId, u.id)));
      }
      // Stay well under the mail server's sending rate.
      if (opts.gapMs !== 0) await pause(opts.gapMs ?? 300);
    }
  }
  await recordEventSafe({
    key: "announcement.sent",
    category: "messaging",
    actor: opts.staffId ? { type: "staff", id: opts.staffId } : { type: "system" },
    target: { type: "announcement", id: a.key },
    channel: "job",
    result: failed ? "failed" : "ok",
    metadata: { emailed, notified, failed },
  });
  return { emailed, notified, failed };
}

/** Retry emails that failed (not opt-outs): clears their claim so the next run picks them up. */
export async function retryFailed(key: string) {
  await db
    .delete(announcementDeliveries)
    .where(and(eq(announcementDeliveries.announcementKey, key), isNull(announcementDeliveries.emailedAt), isNotNull(announcementDeliveries.skipped), sql`${announcementDeliveries.skipped} <> 'opted_out'`));
}

export async function setProductEmails(token: string, on: boolean) {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return null;
  const [u] = await db.update(users).set({ productEmails: on }).where(eq(users.emailToken, token)).returning({ email: users.email });
  return u ?? null;
}
