"use server";

import { redirect } from "next/navigation";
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
import { createSession, destroySession, requireUser } from "@/server/auth";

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
  if (existing) return { error: "That email already has an account. Log in instead?", fields: fieldsOf(fd) };

  const [user] = await db
    .insert(users)
    .values({ name, email, passwordHash: await hashPassword(password) })
    .returning();
  await createSession(user.id);
  await recordEventSafe({
    key: "account.signed_up",
    category: "customer",
    actor: { type: "user", id: user.id },
    target: { type: "user", id: user.id },
    channel: "web",
    result: "ok",
    metadata: { method: "password" },
  });
  redirect("/onboarding");
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const user = email ? await db.query.users.findFirst({ where: eq(users.email, email) }) : null;
  if (user && !user.passwordHash) {
    return { error: "This account signs in with Google. Use Continue with Google.", fields: fieldsOf(fd) };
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
  await createSession(user.id);
  await recordEventSafe({
    key: "account.login",
    category: "customer",
    actor: { type: "user", id: user.id },
    channel: "web",
    result: "ok",
    metadata: { method: "password" },
  });
  redirect(safeNext(String(fd.get("next") ?? "")) ?? "/app");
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

  const [business] = await db
    .insert(businesses)
    .values({
      ownerId: user.id,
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
  await setupBusinessDefaults(db, business.id, dateKeyInZone(new Date(), business.timezone), country.code);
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
  redirect("/app/services/new?welcome=1");
}
