import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { recordEventSafe } from "./activity";
import { sendMail } from "./email";
import { appUrl } from "./messages";

/**
 * CalBuz's own emails to account holders (welcome, support), sent from the
 * team's address rather than the bookings address.
 *
 *   HELLO_FROM      sender, default "CalBuz <hello@calbuz.com>"
 *   SUPPORT_INBOX   where new support requests are announced, default hello@calbuz.com
 */
export const helloFrom = () => process.env.HELLO_FROM?.trim() || "CalBuz <hello@calbuz.com>";
export const helloAddress = () => helloFrom().match(/<([^>]+)>/)?.[1] ?? helloFrom();
export const supportInbox = () => process.env.SUPPORT_INBOX?.trim() || helloAddress();

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A plain letter: heading, paragraphs (or "• " bullet lines), one button. */
export function letter(heading: string, paragraphs: string[], button: { label: string; url: string }, footer: string) {
  const html = `<!doctype html><html><body style="margin:0;background:#F6F7FC;font-family:'DM Sans',Arial,Helvetica,sans-serif;color:#0E0F17">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="max-width:520px;background:#fff;border:1px solid #DCDDE9;border-radius:24px" cellpadding="0" cellspacing="0">
<tr><td style="padding:28px 24px 4px"><p style="margin:0 0 14px;font-weight:bold;color:#3B35E1;font-size:15px">CalBuz</p><h1 style="margin:0;font-size:22px">${esc(heading)}</h1></td></tr>
${paragraphs.map((p) => `<tr><td style="padding:8px 24px;font-size:15px;line-height:1.55;white-space:pre-line">${esc(p)}</td></tr>`).join("")}
<tr><td style="padding:16px 24px 28px"><a href="${esc(button.url)}" style="display:inline-block;background:#3B35E1;color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:12px">${esc(button.label)}</a></td></tr>
</table>
<p style="color:#56596D;font-size:12px;margin:16px 0 0;max-width:520px">${esc(footer)}</p>
</td></tr></table></body></html>`;
  const text = `${heading}\n\n${paragraphs.join("\n\n")}\n\n${button.label}: ${button.url}\n\n${footer}`;
  return { html, text };
}

/** Once per account, right after sign-up. Never blocks sign-up. */
export async function sendWelcomeEmail(userId: string): Promise<void> {
  try {
    // Claim first so two sign-in paths can't both send it.
    const [user] = await db
      .update(users)
      .set({ welcomeEmailAt: new Date() })
      .where(and(eq(users.id, userId), isNull(users.welcomeEmailAt)))
      .returning();
    if (!user) return;
    const first = user.name.split(/\s+/)[0] || user.name;
    const { html, text } = letter(
      `Welcome to CalBuz, ${first}!`,
      [
        "Thanks for joining. CalBuz gives you a booking page clients can use any time, so you spend less time on messages and more on your work.",
        "Three steps to your first booking:\n• Set your working hours\n• Add a service with its price and length\n• Share your booking link on WhatsApp, Instagram or your website",
        "There's a short tour waiting in your dashboard. If you get stuck, reply to this email or open Help & support in CalBuz. A real person reads every message.",
      ],
      { label: "Open your dashboard", url: appUrl("/app") },
      "You're getting this because you created a CalBuz account.",
    );
    try {
      await sendMail({ from: helloFrom(), replyTo: helloAddress(), to: user.email, subject: "Welcome to CalBuz", html, text });
    } catch (err) {
      // Let a later sign-in try again.
      await db.update(users).set({ welcomeEmailAt: null }).where(eq(users.id, userId));
      throw err;
    }
    await recordEventSafe({
      key: "account.welcome_email",
      category: "messaging",
      actor: { type: "system" },
      target: { type: "user", id: userId },
      channel: "job",
      result: "ok",
    });
  } catch (err) {
    console.error("[email] welcome failed", userId, err);
  }
}
