"use server";
import { screenIdentity } from "@/server/workspace-safety";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { sendSignupAlert, sendWelcomeEmail } from "@/server/platform-email";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { businesses, users } from "@/db/schema";
import { setupBusinessDefaults } from "@/db/defaults";
import { hashPassword, verifyPassword } from "@/lib/password";
import { countryInfo, isTimeZone } from "@/lib/countries";
import { examplePhone, normalizePhone } from "@/lib/phone";
import { isValidBusinessSlug, slugify } from "@/lib/slug";
import { dateKeyInZone } from "@/lib/time";
import { safeNext } from "@/lib/safe-next";
import { recordEventSafe } from "@/server/activity";
import { TRIAL_NEXT, trialAuthPath } from "@/lib/trial";
import { beginTrial, trialExpiry } from "@/server/trial";
import { PASSWORD_WAIT_MINUTES, cleanCode } from "@/lib/login-rules";
import { finishReset, finishSignup, passwordLocked, requestReset, resendCode, startSignup, TAKEN } from "@/server/account-access";
import { signupSource, createSession, destroySession, getCurrentSession, requireUser } from "@/server/auth";

export type FormState = { error?: string; fields?: Record<string, string> } | undefined;

const fieldsOf = (fd: FormData) =>
  Object.fromEntries([...fd.entries()].filter(([k]) => k !== "password").map(([k, v]) => [k, String(v)]));

const signupSchema = z.object({
  name: z.string().trim().min(2, "Please enter your name."),
  email: z.string().trim().toLowerCase().email("Please enter a valid email."),
  password: z.string().min(8, "Use at least 8 characters for your password."),
});

export async function signup(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = signupSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields: fieldsOf(fd) };
  const { name, email, password } = parsed.data;

  const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (existing) return { error: TAKEN, fields: fieldsOf(fd) };

  const trial = fd.get("next") === TRIAL_NEXT;
  const step = await startSignup({ name, email, password, trial });
  if (step === "sent") redirect("/signup/confirm");
  if (step !== "direct") return { ...step, fields: fieldsOf(fd) };
  const [user] = await db
    .insert(users)
    .values({ name, email, signupSource: await signupSource(), passwordHash: await hashPassword(password) })
    .returning();
  return welcome(user, trial);
}

/** The code from the email: the account is made and its owner goes on to set up their page. */
export async function confirmSignup(_: FormState, fd: FormData): Promise<FormState> {
  const done = await finishSignup(cleanCode(String(fd.get("code") ?? "")));
  return "error" in done ? { error: done.error } : welcome(done.user, done.trial);
}

export type CodeState = { error?: string; ok?: string; email?: string } | undefined;

/** "Send a new code", to the same address or a corrected one. */
export async function resendSignupCode(_: CodeState, fd: FormData): Promise<CodeState> {
  const typed = String(fd.get("email") ?? "");
  const email = typed ? signupSchema.shape.email.safeParse(typed) : null;
  if (email && !email.success) return { error: email.error.issues[0].message, email: typed };
  const res = await resendCode(email?.data);
  if ("error" in res) return { ...res, email: typed || undefined };
  refresh(); // the page names the address
  return res;
}

/** A new account's first login. */
async function welcome(user: typeof users.$inferSelect, trial: boolean): Promise<FormState> {
  const sessionId = await createSession(user.id, undefined, { isNew: true });
  if (!sessionId) return { error: "Your workspace is suspended. Contact CalBuz support for a review." };
  await recordEventSafe({
    key: "account.signed_up",
    category: "customer",
    actor: { type: "user", id: user.id },
    target: { type: "user", id: user.id },
    channel: "web",
    result: "ok",
    metadata: { method: "password" },
  });
  after(() => sendWelcomeEmail(user.id));
  after(() => sendSignupAlert(user.id, "password"));
  await screenIdentity({ ownerId: user.id }, "signup", user.name);
  redirect(trial ? await beginTrial(user.id, sessionId) : "/onboarding");
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(fd.get("password") ?? "");
  const user = email ? await db.query.users.findFirst({ where: eq(users.email, email) }) : null;
  if (user && !user.passwordHash) {
    return { error: "This account signs in with Google. Use Continue with Google, or set a password with “Forgot password?”.", fields: fieldsOf(fd) };
  }
  if (user && (await passwordLocked(user.id))) {
    return { error: `Too many wrong passwords. Wait ${PASSWORD_WAIT_MINUTES} minutes, or set a new password with “Forgot password?”.`, fields: fieldsOf(fd) };
  }
  if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
    // No email in the record: the account id only when one matched.
    await recordEventSafe({
      key: "account.login",
      category: "security",
      actor: user ? { type: "user", id: user.id } : { type: "anonymous" },
      channel: "web",
      result: "failed",
      reasonCode: user ? "wrong_password" : "unknown_account",
      metadata: { method: "password" },
    });
    return { error: "Email or password is wrong.", fields: fieldsOf(fd) };
  }
  const sessionId = await createSession(user.id);
  if (!sessionId) return { error: "Your workspace is suspended. Contact CalBuz support for a review." };
  await recordEventSafe({
    key: "account.login",
    category: "customer",
    actor: { type: "user", id: user.id },
    channel: "web",
    result: "ok",
    metadata: { method: "password" },
  });
  if (fd.get("next") === TRIAL_NEXT) redirect(await beginTrial(user.id, sessionId));
  redirect(safeNext(String(fd.get("next") ?? "")) ?? "/app");
}

export type ResetState = { error?: string; sent?: string } | undefined;

/** "Forgot password": the answer is the same whether or not the address has an account. */
export async function forgotPassword(_: ResetState, fd: FormData): Promise<ResetState> {
  const email = signupSchema.shape.email.safeParse(String(fd.get("email") ?? ""));
  if (!email.success) return { error: email.error.issues[0].message };
  await requestReset(email.data);
  return { sent: email.data };
}

/** Sets the password for the account whose link this browser opened, and logs in. */
export async function setNewPassword(_: FormState, fd: FormData): Promise<FormState> {
  const password = signupSchema.shape.password.safeParse(String(fd.get("password") ?? ""));
  if (!password.success) return { error: password.error.issues[0].message };
  const user = await finishReset(password.data);
  if (!user) return { error: "This link has been used or is too old. Ask for a new one." };
  redirect((await createSession(user.id)) ? "/app" : "/login?error=suspended");
}

export async function requestTrial() {
  const current = await getCurrentSession();
  if (!current) redirect(trialAuthPath("login"));
  redirect(await beginTrial(current.user.id, current.session.id));
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

const businessSchema = z.object({
  name: z.string().trim().min(2, "Please enter your business name.").max(80),
  slug: z.string().trim().toLowerCase(),
  whatsapp: z.string().trim(),
  address: z.string().trim().max(200).optional(),
  country: z.string().trim().toUpperCase(),
  timezone: z.string().trim().optional(),
});

export async function createBusiness(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = businessSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields: fieldsOf(fd) };
  const { name, address } = parsed.data;
  const slug = slugify(parsed.data.slug || name);
  const unsafe = await screenIdentity({ ownerId: user.id }, "workspace", name, parsed.data.slug, slug);
  if (unsafe) return unsafe;
  if (!isValidBusinessSlug(slug)) {
    return { error: "Pick a link name with 3–48 letters, numbers or dashes.", fields: fieldsOf(fd) };
  }
  const country = countryInfo(parsed.data.country);
  if (!country) return { error: "Please pick your country.", fields: fieldsOf(fd) };
  const timezone =
    parsed.data.timezone && isTimeZone(parsed.data.timezone) ? parsed.data.timezone : (country.timezone ?? "UTC");
  const whatsappNumber = parsed.data.whatsapp ? normalizePhone(parsed.data.whatsapp, country.code) : null;
  if (parsed.data.whatsapp && !whatsappNumber) {
    const ex = examplePhone(country.code);
    return { error: `Please enter a valid mobile number${ex ? `, like ${ex}` : ""}.`, fields: fieldsOf(fd) };
  }
  if (!whatsappNumber && country.contact !== "email") {
    return { error: "Please enter your WhatsApp number so clients can reach you.", fields: fieldsOf(fd) };
  }
  const taken = await db.query.businesses.findFirst({ where: eq(businesses.slug, slug) });
  if (taken) return { error: `calbuz.com/${slug} is taken. Try another link name.`, fields: fieldsOf(fd) };

  const business = await db.transaction(async (tx) => {
    // Serialize duplicate submissions so one owner can't get two trial workspaces.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for("update");
    if (await tx.query.businesses.findFirst({ where: eq(businesses.ownerId, user.id), columns: { id: true } }))
      return null;
    const [created] = await tx
      .insert(businesses)
      .values({
        ownerId: user.id,
        // Every new workspace starts with a free month of Pro.
        trialEndsAt: trialExpiry,
        name,
        slug,
        whatsappNumber,
        address: address || null,
        country: country.code,
        timezone,
        currency: country.currency,
        defaultLanguage: country.language,
        contactMode: whatsappNumber ? country.contact : "email",
        fridayBreakEnabled: country.fridayBreak,
      })
      .returning();
    await setupBusinessDefaults(tx, created.id, dateKeyInZone(new Date(), created.timezone), country.code);
    return created;
  });
  if (!business) redirect("/app");
  await recordEventSafe({
    key: "workspace.created",
    category: "customer",
    businessId: business.id,
    actor: { type: "user", id: user.id },
    target: { type: "workspace", id: business.id },
    channel: "web",
    result: "ok",
    metadata: { country: country.code, contact_mode: business.contactMode },
  });
  if (business.trialEndsAt)
    await recordEventSafe({
      key: "billing.trial_started",
      category: "billing",
      actor: { type: "user", id: user.id },
      businessId: business.id,
      channel: "web",
      result: "ok",
    });
  redirect("/app/services/new?welcome=1");
}
