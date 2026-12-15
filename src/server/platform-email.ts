import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { recordEventSafe } from "./activity";
import { sendMail } from "./email";
import { appUrl } from "./messages";
import { emailShell, type ShellInput } from "@/lib/email-shell";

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

/** CalBuz's own letter in the shared email design: heading, paragraphs (or "• " bullet lines), one button. */
export function letter(
  heading: string,
  paragraphs: string[],
  button: { label: string; url: string },
  footer: string,
  badge?: ShellInput["badge"],
) {
  return emailShell({ origin: appUrl(), preheader: paragraphs[0]?.slice(0, 140), badge, heading, paragraphs, button, footer });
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
        "Thanks for joining. Your booking page takes appointments day and night, sends the reminders for you, and keeps your calendar in one place, so you spend less time on messages and more on your work.",
        "Three steps to your first booking:\n• Set your working hours and days off\n• Add a service with its price and length\n• Share your booking link on WhatsApp, Instagram or your website",
        "A one-minute tour is waiting in your dashboard. Stuck on anything? Just reply to this email or open Help & support. A real person reads every message.",
      ],
      { label: "Open your dashboard", url: appUrl("/app") },
      "You're getting this because you created a CalBuz account.",
      { label: "Welcome aboard", tone: "info" },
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
