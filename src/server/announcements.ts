import "server-only";
import { and, count, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { announcementDeliveries, businesses, users } from "@/db/schema";
import type { Announcement } from "@/lib/announcements";
import { emailShell } from "@/lib/email-shell";
import { founderLetterEmail } from "@/lib/founder-letter";
import { LEGAL } from "@/lib/legal";
import { recordEventSafe } from "./activity";
import { sendMail } from "./email";
import { appUrl } from "./messages";
import { notify } from "./notifications";
import { helloAddress, helloFrom } from "./platform-email";

export const unsubscribeUrl = (token: string) => appUrl(`/unsubscribe/${token}`);

/** The founder's own address, set up as a sender with the mail provider. */
export const founderFrom = () => process.env.FOUNDER_FROM?.trim() || "Burhan at CalBuz <burhan@calbuz.com>";
const addressOf = (from: string) => from.match(/<([^>]+)>/)?.[1] ?? from;

/** Who an announcement comes from, and where replies go. */
export function announcementSender(a: Announcement) {
  const from = a.sender === "founder" ? founderFrom() : helloFrom();
  return { from, replyTo: a.sender === "founder" ? addressOf(from) : helloAddress() };
}

const link = (url: string) => (url.startsWith("/") ? appUrl(url) : url);

/**
 * The email for one person. `token` is their unsubscribe token; leave it out for
 * someone without an account (a one-off send), who then gets no unsubscribe link.
 */
export function announcementEmail(a: Announcement, name: string | null, token: string | null) {
  const first = name ? name.split(/\s+/)[0] || name : null;
  if (a.letter) {
    const L = a.letter;
    return founderLetterEmail({
      origin: appUrl(),
      preheader: a.paragraphs.slice(0, 2).join(" ").slice(0, 140),
      firstName: first,
      letter: {
        ...L,
        greeting: a.heading,
        paragraphs: a.paragraphs,
        closing: { ...L.closing, link: { ...L.closing.link, url: link(L.closing.link.url) } },
        signature: {
          ...L.signature,
          avatar: L.signature.avatar ? link(L.signature.avatar) : undefined,
          links: L.signature.links.map((l) => ({ ...l, url: link(l.url) })),
        },
        promo: { ...L.promo, button: { ...L.promo.button, url: link(L.promo.button.url) } },
      },
      footer: token
        ? "You're getting this because you have a CalBuz account. Booking and account emails aren't affected by unsubscribing."
        : `${L.signature.name} sent this to you personally.`,
      unsubscribeUrl: token ? unsubscribeUrl(token) : null,
      postal: LEGAL.legalAddress ? `${LEGAL.legalName} · ${LEGAL.legalAddress}` : null,
    });
  }
  return emailShell({
    origin: appUrl(),
    preheader: a.paragraphs[0]?.slice(0, 140),
    badge: { label: a.badge ?? "Product update", tone: "info" },
    heading: first ? `${a.heading}, ${first}` : a.heading,
    paragraphs: a.paragraphs,
    sections: a.sections?.map((s) => ({ title: s.title, body: s.body, button: { label: s.button.label, url: appUrl(s.button.path) } })),
    button: a.button ? { label: a.button.label, url: appUrl(a.button.path) } : null,
    footer: token
      ? "You're getting this because you have a CalBuz account. Booking and account emails aren't affected by unsubscribing."
      : "The CalBuz team sent this to you personally.",
    unsubscribeUrl: token ? unsubscribeUrl(token) : null,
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

      const r = await reachUser(a, u);
      notified += r.notified;
      if (r.result === "emailed") emailed++;
      else if (r.result === "failed") failed++;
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

type Recipient = { id: string; email: string; name: string; productEmails: boolean; token: string };

/** One claimed account: the bell notification for each workspace, then the email unless they opted out. */
async function reachUser(a: Announcement, u: Recipient, bell = true): Promise<{ notified: number; result: "emailed" | "failed" | "opted_out" }> {
  let notified = 0;
  const owned = bell ? await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.ownerId, u.id)) : [];
  for (const b of owned) {
    await notify({ businessId: b.id, kind: "announcement", ...a.notification });
    notified++;
  }
  if (!u.productEmails) return { notified, result: "opted_out" };
  try {
    const { html, text } = announcementEmail(a, u.name, u.token);
    await sendMail({
      ...announcementSender(a),
      to: u.email,
      subject: a.subject,
      html,
      text,
      unsubscribe: { url: unsubscribeUrl(u.token), post: appUrl(`/api/unsubscribe?t=${u.token}`) },
    });
    await db
      .update(announcementDeliveries)
      .set({ emailedAt: new Date(), skipped: null })
      .where(and(eq(announcementDeliveries.announcementKey, a.key), eq(announcementDeliveries.userId, u.id)));
    return { notified, result: "emailed" };
  } catch (err) {
    await db
      .update(announcementDeliveries)
      .set({ skipped: String((err as Error)?.message ?? err).slice(0, 200) })
      .where(and(eq(announcementDeliveries.announcementKey, a.key), eq(announcementDeliveries.userId, u.id)));
    return { notified, result: "failed" };
  }
}

export const MAX_DIRECT = 50;

/**
 * "Name <a@b.com>", "a@b.com" or several, separated by commas, semicolons or new lines.
 * Duplicates are dropped; anything that isn't an address comes back in `invalid`.
 */
export function parseRecipients(raw: string): { list: { email: string; name: string | null }[]; invalid: string[] } {
  const list: { email: string; name: string | null }[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(/[\n;,]+/).map((p) => p.trim()).filter(Boolean)) {
    const m = part.match(/^(?:"?([^"<]*?)"?\s*)?<([^<>\s]+)>$/);
    const email = (m ? m[2] : part).toLowerCase();
    if (!/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(email) || email.length > 254) {
      invalid.push(part);
      continue;
    }
    if (seen.has(email)) continue;
    seen.add(email);
    list.push({ email, name: m?.[1]?.trim() || null });
  }
  return { list, invalid };
}

/**
 * Sends one announcement to the addresses staff typed, each as its own email
 * (nobody sees anyone else). Someone with an account counts as reached, gets the
 * bell notification too, and is skipped if they unsubscribed from product news.
 */
export async function sendAnnouncementTo(a: Announcement, people: { email: string; name: string | null }[], staffId: string) {
  const sent: string[] = [], unsubscribed: string[] = [], failed: string[] = [];
  for (const p of people.slice(0, MAX_DIRECT)) {
    const [u] = await db
      .select({ id: users.id, email: users.email, name: users.name, productEmails: users.productEmails, token: users.emailToken })
      .from(users)
      .where(sql`lower(${users.email}) = ${p.email}`)
      .limit(1);
    if (u) {
      // Someone the broadcast already reached gets the email again, but no second bell notification.
      const [fresh] = await db
        .insert(announcementDeliveries)
        .values({ announcementKey: a.key, userId: u.id, skipped: u.productEmails ? null : "opted_out" })
        .onConflictDoNothing()
        .returning({ userId: announcementDeliveries.userId });
      const r = await reachUser(a, { ...u, name: p.name ?? u.name }, !!fresh);
      (r.result === "emailed" ? sent : r.result === "opted_out" ? unsubscribed : failed).push(p.email);
    } else {
      try {
        const { html, text } = announcementEmail(a, p.name, null);
        await sendMail({ ...announcementSender(a), to: p.email, subject: a.subject, html, text });
        sent.push(p.email);
      } catch (err) {
        console.error("[announcements] direct send failed", p.email, err);
        failed.push(p.email);
      }
    }
    await pause(300);
  }
  await recordEventSafe({
    key: "announcement.sent_direct",
    category: "messaging",
    actor: { type: "staff", id: staffId },
    target: { type: "announcement", id: a.key },
    channel: "job",
    result: failed.length ? "failed" : "ok",
    metadata: { emailed: sent.length, unsubscribed: unsubscribed.length, failed: failed.length },
  });
  return { sent, unsubscribed, failed };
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
