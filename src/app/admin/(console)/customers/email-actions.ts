"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { emailShell } from "@/lib/email-shell";
import { recordEvent } from "@/server/activity";
import { describeMailError, sendMail } from "@/server/email";
import { appUrl } from "@/server/messages";
import { helloAddress, helloFrom } from "@/server/platform-email";
import { requireStaffAction } from "@/server/staff";

const schema = z.object({
  userId: z.uuid(),
  subject: z.string().trim().min(3, "Add a subject.").max(160, "Keep the subject under 160 characters."),
  heading: z.string().trim().max(120).optional(),
  body: z.string().trim().min(10, "Write a message first.").max(5000, "Keep the message under 5,000 characters."),
  button: z.boolean(),
});

export type CustomerEmailInput = z.input<typeof schema>;
export type CustomerEmailState = { error?: string; ok?: string } | undefined;

/** `{first_name}` and `{name}` in the subject, heading or message become the customer's names. */
const fill = (s: string, name: string) => s.replaceAll("{first_name}", name.split(/\s+/)[0] || name).replaceAll("{name}", name);

/** A one-off email from the CalBuz team (hello@) to one account holder, in the CalBuz email design. */
export async function emailCustomer(input: CustomerEmailInput): Promise<CustomerEmailState> {
  const ctx = await requireStaffAction("support.reply", "admin.customers.email");
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { userId, button } = parsed.data;
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user) return { error: "That account is gone." };

  const subject = fill(parsed.data.subject, user.name);
  const heading = fill(parsed.data.heading || parsed.data.subject, user.name);
  // Blank lines separate paragraphs; lines starting with "• " or "- " become bullets.
  const paragraphs = fill(parsed.data.body, user.name)
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/^- /gm, "• ").trim())
    .filter(Boolean);
  const { html, text } = emailShell({
    origin: appUrl(),
    preheader: paragraphs[0]?.slice(0, 140),
    heading,
    paragraphs,
    button: button ? { label: "Open CalBuz", url: appUrl("/app") } : null,
    footer: "You're getting this because you have a CalBuz account. Just reply to this email to reach the CalBuz team.",
  });
  let result: "ok" | "failed" = "ok";
  let failure: ReturnType<typeof describeMailError> | null = null;
  try {
    await sendMail({ from: helloFrom(), replyTo: helloAddress(), to: user.email, subject, html, text });
  } catch (err) {
    console.error("[admin] customer email failed", userId, err);
    result = "failed";
    failure = describeMailError(err);
  }
  await recordEvent({
    key: "staff.customer_email",
    category: "staff",
    actor: { type: "staff", id: ctx.user.id },
    target: { type: "user", id: userId },
    channel: "web",
    result,
    reasonCode: failure ? failure.code.slice(0, 40) : null,
    metadata: { subject: subject.slice(0, 160), length: parsed.data.body.length, ...(failure ? { smtp_error: failure.detail } : {}) },
  });
  return result === "ok"
    ? { ok: `Email sent: “${subject}”.` }
    : { error: `The email couldn't be sent. The mail server said: ${failure!.code}: ${failure!.detail}` };
}
