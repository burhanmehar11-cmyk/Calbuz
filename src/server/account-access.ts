import "server-only";
import { cookies } from "next/headers";
import { after } from "next/server";
import { and, count, desc, eq, gt, inArray, isNull, lt, sql, sum } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, passwordResets, pendingSignups, sessions, users, type PendingSignup, type User } from "@/db/schema";
import {
  CODE_GAP_SECONDS,
  CODE_MINUTES,
  CODE_TRIES,
  codeHash,
  CODES_PER_ADDRESS,
  CODES_PER_SIGNUP,
  CODES_PER_VISITOR,
  locked,
  newCode,
  PASSWORD_TRIES,
  PASSWORD_WAIT_MINUTES,
  RESET_MINUTES,
  RESETS_PER_ACCOUNT,
  RESETS_PER_VISITOR,
  sameHash,
} from "@/lib/login-rules";
import { hashPassword, randomToken, sha256 } from "@/lib/password";
import { siteUrl } from "@/lib/seo";
import { recordEventSafe } from "./activity";
import { signupSource } from "./auth";
import { mailTransportName } from "./email";
import { sendPasswordChangedEmail, sendPasswordRemovedEmail, sendResetEmail, sendSignupCodeEmail } from "./platform-email";
import { visitorKey } from "./visitor";

/**
 * Who an account belongs to: the person who can read mail at its address. See docs/login.md.
 *
 * - A sign-up with a password gets a code by email, and the account is made once the code is right.
 * - "Forgot password" sends a link that works once. A new password ends every other login.
 * - Continue with Google proves the address too. Any password set on it before that could be anyone's, so it goes.
 */

const SIGNUP_COOKIE = "calbuz_signup";
const RESET_COOKIE = "calbuz_reset";
export const RESET_PATH = "/reset-password";

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
const cookieOptions = (path: string, minutes: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path,
  maxAge: minutes * 60,
});

/** Codes need a mail server. SIGNUP_CODES=off turns them off should mail ever stop arriving; "on" is for tests. */
const codesOn = () => (process.env.SIGNUP_CODES ? process.env.SIGNUP_CODES === "on" : mailTransportName() === "smtp");

const TOO_MANY = "That's a lot of codes in an hour. Try again later, or use Continue with Google.";
const NOT_SENT = "We couldn't send the email. Check the address and try again.";
export const TAKEN = "That email already has an account. Log in instead?";

/* ---------- Sign up with a code ---------- */

async function tooManyCodes(email: string, visitor: string): Promise<boolean> {
  const sent = async (whose: ReturnType<typeof eq>) => {
    const [row] = await db
      .select({ n: sum(pendingSignups.sent).mapWith(Number) })
      .from(pendingSignups)
      .where(and(whose, gt(pendingSignups.sentAt, ago(60))));
    return row.n ?? 0;
  };
  const [address, person] = await Promise.all([
    sent(eq(pendingSignups.email, email)),
    visitor === "unknown" ? 0 : sent(eq(pendingSignups.visitor, visitor)),
  ]);
  return address >= CODES_PER_ADDRESS || person >= CODES_PER_VISITOR;
}

const emailTaken = async (email: string) => !!(await db.query.users.findFirst({ where: eq(users.email, email), columns: { id: true } }));

async function mailCode(to: { email: string }, code: string): Promise<boolean> {
  try {
    await sendSignupCodeEmail(to, code);
    return true;
  } catch (err) {
    console.error("[signup] code not sent", err instanceof Error ? err.message : err);
    await recordEventSafe({ key: "account.signup_code", category: "security", actor: { type: "anonymous" }, channel: "email", result: "failed", reasonCode: "send_failed" });
    return false;
  }
}

/**
 * Emails the code. "direct" when there's no mail to send it with, now or at all: better an account whose address is
 * unproven (Google and "Forgot password" still give it to its owner) than nobody able to sign up.
 */
export async function startSignup(who: { name: string; email: string; password: string; trial: boolean }): Promise<"sent" | "direct" | { error: string }> {
  if (!codesOn()) return "direct";
  const visitor = await visitorKey();
  if (await tooManyCodes(who.email, visitor)) return { error: TOO_MANY };
  const code = newCode();
  if (!(await mailCode(who, code))) return "direct";
  await remember({ email: who.email, name: who.name, passwordHash: await hashPassword(who.password), trial: who.trial, visitor }, code);
  return "sent";
}

/** Saves a sign-up that waits for `code`, and ties it to this browser. */
async function remember({ email, name, passwordHash, trial, visitor }: Pick<PendingSignup, "email" | "name" | "passwordHash" | "trial" | "visitor">, code: string) {
  const token = randomToken(32);
  const id = sha256(token);
  await db.insert(pendingSignups).values({ id, email, name, passwordHash, trial, visitor, codeHash: codeHash(id, code) });
  (await cookies()).set(SIGNUP_COOKIE, token, cookieOptions("/signup", 24 * 60));
}

/** The sign-up this browser is in the middle of. */
export async function currentSignup(): Promise<PendingSignup | null> {
  const token = (await cookies()).get(SIGNUP_COOKIE)?.value;
  if (!token) return null;
  return (await db.query.pendingSignups.findFirst({ where: and(eq(pendingSignups.id, sha256(token)), gt(pendingSignups.sentAt, ago(24 * 60))) })) ?? null;
}

/** A new code, to the same address or a corrected one. The old code stops working. */
export async function resendCode(newEmail?: string): Promise<{ ok: string } | { error: string }> {
  const row = await currentSignup();
  if (!row) return { error: "This sign-up has expired. Please start again." };
  const email = newEmail ?? row.email;
  if (await emailTaken(email)) return { error: TAKEN };
  if (row.sentAt > new Date(Date.now() - CODE_GAP_SECONDS * 1000)) return { error: "We've just sent one. Give it half a minute to arrive." };
  if (row.sent >= CODES_PER_SIGNUP || (await tooManyCodes(email, row.visitor ?? "unknown"))) return { error: TOO_MANY };
  const code = newCode();
  const moved = email !== row.email;
  // Claimed before sending, so two quick clicks can't send two.
  const [claimed] = await db
    .update(pendingSignups)
    .set(moved ? { codeHash: "" } : { codeHash: codeHash(row.id, code), attempts: 0, sent: row.sent + 1, sentAt: new Date() })
    .where(and(eq(pendingSignups.id, row.id), eq(pendingSignups.codeHash, row.codeHash)))
    .returning({ id: pendingSignups.id });
  if (!claimed) return { error: "We've just sent one. Give it half a minute to arrive." };
  // A corrected address gets a row of its own. The old row stays, spent, as the count of what its address was sent.
  if (moved) await remember({ ...row, email }, code);
  return (await mailCode({ email }, code)) ? { ok: `We've sent a new code to ${email}.` } : { error: NOT_SENT };
}

/** The right code makes the account. */
export async function finishSignup(code: string): Promise<{ user: User; trial: boolean } | { error: string }> {
  const row = await currentSignup();
  if (!row) return { error: "This sign-up has expired. Please start again." };
  if (code.length !== 6) return { error: "The code has 6 digits." };
  // Counted before it's checked, so guesses made at the same moment all count.
  const [tried] = await db
    .update(pendingSignups)
    .set({ attempts: sql`${pendingSignups.attempts} + 1` })
    .where(and(eq(pendingSignups.id, row.id), lt(pendingSignups.attempts, CODE_TRIES), gt(pendingSignups.sentAt, ago(CODE_MINUTES))))
    .returning({ hash: pendingSignups.codeHash });
  if (!tried) return { error: "That code no longer works. Send a new one below." };
  if (!sameHash(tried.hash, codeHash(row.id, code))) return { error: "That code isn't right. Check the latest email from us." };
  const [user] = await db
    .insert(users)
    .values({ name: row.name, email: row.email, passwordHash: row.passwordHash, emailConfirmedAt: new Date(), signupSource: await signupSource() })
    .onConflictDoNothing()
    .returning();
  if (!user) return { error: TAKEN };
  await db.delete(pendingSignups).where(eq(pendingSignups.email, row.email));
  (await cookies()).delete({ name: SIGNUP_COOKIE, path: "/signup" });
  return { user, trial: row.trial };
}

/* ---------- Passwords ---------- */

/** Too many wrong passwords lately: the account waits. Its owner can still use Google or "Forgot password". */
export async function passwordLocked(userId: string): Promise<boolean> {
  const recent = await db
    .select({ result: activityEvents.result })
    .from(activityEvents)
    .where(
      and(
        eq(activityEvents.actorId, userId),
        inArray(activityEvents.key, ["account.login", "account.reset"]),
        gt(activityEvents.occurredAt, ago(PASSWORD_WAIT_MINUTES)),
      ),
    )
    .orderBy(desc(activityEvents.occurredAt))
    .limit(PASSWORD_TRIES);
  return locked(recent);
}

/** Emails the account a link to set a new password. Quietly nothing when it has had enough of them. */
export async function sendReset(user: Pick<User, "id" | "name" | "email" | "passwordHash">, visitor: string): Promise<boolean> {
  const asked = async (whose: ReturnType<typeof eq>) =>
    (await db.select({ n: count() }).from(passwordResets).where(and(whose, gt(passwordResets.createdAt, ago(60)))))[0].n;
  if ((await asked(eq(passwordResets.userId, user.id))) >= RESETS_PER_ACCOUNT) return false;
  if (visitor !== "unknown" && (await asked(eq(passwordResets.visitor, visitor))) >= RESETS_PER_VISITOR) return false;
  const token = randomToken(32);
  await db.insert(passwordResets).values({ id: sha256(token), userId: user.id, visitor });
  await sendResetEmail(user, siteUrlOrLocal(`${RESET_PATH}/open?t=${token}`));
  await recordEventSafe({ key: "account.reset_requested", category: "security", actor: { type: "anonymous" }, target: { type: "user", id: user.id }, channel: "email", result: "ok" });
  return true;
}

/** People log in at the site's own address; a local or preview server answers for itself. */
const siteUrlOrLocal = (path: string) => (process.env.VERCEL_ENV === "production" ? siteUrl(path) : new URL(path, process.env.APP_URL || "http://localhost:3000").href);

/** "Forgot password". Says the same whether or not there's an account, and takes as long. */
export async function requestReset(email: string): Promise<void> {
  const visitor = await visitorKey();
  after(async () => {
    try {
      const user = await db.query.users.findFirst({ where: eq(users.email, email) });
      if (user) await sendReset(user, visitor);
    } catch (err) {
      console.error("[reset] link not sent", err instanceof Error ? err.message : err);
    }
  });
}

/** The link moves its secret from the address into a cookie, so it isn't left in the address bar or history. */
export async function openReset(token: string | null) {
  if (token && /^[A-Za-z0-9_-]{20,80}$/.test(token)) (await cookies()).set(RESET_COOKIE, token, cookieOptions(RESET_PATH, RESET_MINUTES));
}

/** Whose password this browser may set, or null: no link opened, used already, or too old. */
export async function currentReset() {
  const token = (await cookies()).get(RESET_COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({ id: passwordResets.id, user: users })
    .from(passwordResets)
    .innerJoin(users, eq(users.id, passwordResets.userId))
    .where(and(eq(passwordResets.id, sha256(token)), isNull(passwordResets.usedAt), gt(passwordResets.createdAt, ago(RESET_MINUTES))));
  return row ?? null;
}

/** Sets the password and ends every login there was. Whoever has the link reads the account's mail, so that's proof too. */
export async function finishReset(password: string): Promise<User | null> {
  const reset = await currentReset();
  if (!reset) return null;
  const passwordHash = await hashPassword(password);
  const user = await db.transaction(async (tx) => {
    const [mine] = await tx
      .update(passwordResets)
      .set({ usedAt: new Date() })
      .where(and(eq(passwordResets.id, reset.id), isNull(passwordResets.usedAt)))
      .returning({ userId: passwordResets.userId });
    if (!mine) return null;
    await tx.delete(passwordResets).where(and(eq(passwordResets.userId, mine.userId), isNull(passwordResets.usedAt)));
    await tx.delete(sessions).where(eq(sessions.userId, mine.userId));
    const [row] = await tx
      .update(users)
      .set({ passwordHash, emailConfirmedAt: reset.user.emailConfirmedAt ?? new Date() })
      .where(eq(users.id, mine.userId))
      .returning();
    return row;
  });
  if (!user) return null;
  (await cookies()).delete({ name: RESET_COOKIE, path: RESET_PATH });
  await recordEventSafe({ key: "account.reset", category: "security", actor: { type: "user", id: user.id }, channel: "web", result: "ok", metadata: { first_one: !reset.user.passwordHash } });
  after(() => sendPasswordChangedEmail(user));
  return user;
}

/**
 * Google just proved this address belongs to the person signing in. A password from before that was never proven, so
 * it goes, with the logins made so far: whoever typed the address at sign-up may not have been them.
 */
export async function provenByGoogle(user: User): Promise<User> {
  if (user.emailConfirmedAt) return user;
  const row = await db.transaction(async (tx) => {
    const [mine] = await tx
      .update(users)
      .set({ emailConfirmedAt: new Date(), passwordHash: null })
      .where(and(eq(users.id, user.id), isNull(users.emailConfirmedAt)))
      .returning();
    if (mine && user.passwordHash) await tx.delete(sessions).where(eq(sessions.userId, user.id));
    return mine;
  });
  if (!row) return (await db.query.users.findFirst({ where: eq(users.id, user.id) })) ?? user;
  if (user.passwordHash) {
    await recordEventSafe({ key: "account.unproven_login_removed", category: "security", actor: { type: "user", id: user.id }, channel: "web", result: "ok" });
    after(() => sendPasswordRemovedEmail(row));
  }
  return row;
}

/** The daily job: abandoned sign-ups and old links are of no use to anyone. */
export async function forgetLoginLinks(now = new Date()) {
  const old = new Date(now.getTime() - 2 * 86_400_000);
  await db.delete(pendingSignups).where(lt(pendingSignups.sentAt, old));
  await db.delete(passwordResets).where(lt(passwordResets.createdAt, old));
}
