import "server-only";
import { assessIdentity } from "@/lib/workspace-safety";
import { and, count, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { recordEventSafe } from "./activity";
import { sendMail } from "./email";
import { appUrl } from "./messages";
import { emailShell, type ShellInput } from "@/lib/email-shell";
import { CODE_MINUTES, RESET_MINUTES } from "@/lib/login-rules";
import { siteUrl } from "@/lib/seo";

/**
 * CalBuz's own emails to account holders (welcome, support), sent from the
 * team's address rather than the bookings address.
 *
 *   HELLO_FROM      sender, default "CalBuz <hello@calbuz.com>"
 *   SUPPORT_INBOX   where new support requests are announced, default hello@calbuz.com
 *   New sign-ups and support requests are also announced to the ADMIN_EMAILS addresses.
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
    const first = assessIdentity("signup", [user.name]) ? null : user.name.split(/\s+/)[0] || user.name;
    const { html, text } = letter(
      first ? `Welcome to CalBuz, ${first}!` : "Welcome to CalBuz!",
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

/** The code that finishes a sign-up. Goes to an address nobody has proven yet, so it repeats nothing that was typed. */
export async function sendSignupCodeEmail(to: { email: string }, code: string): Promise<void> {
  const { html, text } = emailShell({
    origin: appUrl(),
    preheader: "Type it on the sign-up page to finish creating your account.",
    heading: `${code.slice(0, 3)} ${code.slice(3)}`,
    paragraphs: [
      `This is your code to finish creating your CalBuz account. Type it on the page you signed up on. It works for ${CODE_MINUTES} minutes.`,
      "Didn't sign up? You can ignore this email: without the code, no account is made with your address.",
    ],
    footer: "You're getting this because someone used this address to sign up for CalBuz.",
  });
  await sendMail({ from: helloFrom(), replyTo: helloAddress(), to: to.email, subject: `${code} is your CalBuz code`, html, text });
}

/** "Forgot password", or the button in Settings. */
export async function sendResetEmail(user: { email: string; passwordHash: string | null }, url: string): Promise<void> {
  const first = !user.passwordHash;
  const { html, text } = letter(
    first ? "Set a password" : "Set a new password",
    [
      first
        ? "You log in to CalBuz with Google today. With a password you can log in with your email address too."
        : "Someone, hopefully you, asked to set a new password for your CalBuz account.",
      `The link works once, for ${RESET_MINUTES} minutes. Setting a password logs you out everywhere else.`,
      "Didn't ask for this? You can ignore this email. Nothing changes until the link is used.",
    ],
    { label: first ? "Set a password" : "Set a new password", url },
    "You're getting this because this address has a CalBuz account.",
  );
  await sendMail({ from: helloFrom(), replyTo: helloAddress(), to: user.email, subject: first ? "Set a password for CalBuz" : "Set a new CalBuz password", html, text });
}

const tellOwner = async (what: string, user: { id: string; email: string }, subject: string, mail: { html: string; text: string }) => {
  try {
    await sendMail({ from: helloFrom(), replyTo: helloAddress(), to: user.email, subject, ...mail });
  } catch (err) {
    console.error(`[email] ${what} failed`, user.id, err);
  }
};

export async function sendPasswordChangedEmail(user: { id: string; email: string }): Promise<void> {
  const mail = letter(
    "Your password was changed",
    ["The password of your CalBuz account was just changed, and every other device was logged out.", "Wasn't you? Set a new password straight away and reply to this email, so we can look into it."],
    { label: "Set a new password", url: siteUrl("/forgot-password") },
    "You're getting this because this address has a CalBuz account.",
    { label: "Security", tone: "info" },
  );
  await tellOwner("password changed", user, "Your CalBuz password was changed", mail);
}

/** See provenByGoogle in account-access.ts. */
export async function sendPasswordRemovedEmail(user: { id: string; email: string }): Promise<void> {
  const mail = letter(
    "You now log in with Google",
    [
      "You just used Continue with Google for an account that was made with a password. We never confirmed that whoever chose that password could read mail at this address. To be safe, we removed it and logged out every other device.",
      "Your bookings, clients and settings haven't changed. Want a password as well? Set a new one with the button below.",
      "If you didn't make this account yourself, reply to this email before you use it.",
    ],
    { label: "Set a password", url: siteUrl("/forgot-password") },
    "You're getting this because this address has a CalBuz account.",
    { label: "Security", tone: "info" },
  );
  await tellOwner("password removed", user, "Your CalBuz account now logs in with Google", mail);
}

/** The CalBuz team's alert addresses (new accounts, support): the platform owners in ADMIN_EMAILS. */
export function adminAlertRecipients(): string[] {
  const raw = process.env.ADMIN_EMAILS ?? "";
  return [...new Set(raw.split(/[,\s]+/).map((s) => s.trim().toLowerCase()).filter((s) => s.includes("@")))];
}

/** Tells the CalBuz team about a new account, right after sign-up. Never blocks sign-up. */
export async function sendSignupAlert(userId: string, method: "password" | "google"): Promise<void> {
  try {
    const to = adminAlertRecipients();
    if (!to.length) return;
    const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
    if (!user) return;
    const label = assessIdentity("signup", [user.name]) ? "Flagged account" : user.name;
    const [{ n }] = await db.select({ n: count() }).from(users);
    const { html, text } = emailShell({
      origin: appUrl(),
      preheader: `${label} (${user.email}) just created a CalBuz account.`,
      badge: { label: "New sign-up", tone: "good" },
      heading: `${label} just signed up`,
      rows: [
        ["Name", label],
        ["Email", user.email],
        ["Signed up with", method === "google" ? "Google" : "Email and password"],
        ["Came from", user.signupSource || "Direct or unknown"],
        ["Time", new Date().toUTCString()],
        ["Accounts now", String(n)],
      ],
      button: { label: "Open in admin", url: appUrl(`/admin/customers/users/${user.id}`) },
      footer: "You're getting this because your address is set to receive CalBuz sign-up alerts.",
    });
    await sendMail({ from: helloFrom(), replyTo: user.email, to: to.join(", "), subject: `New CalBuz sign-up: ${label} (${user.email})`, html, text });
  } catch (err) {
    console.error("[email] sign-up alert failed", userId, err);
  }
}
