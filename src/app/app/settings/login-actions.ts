"use server";

import { requireUser } from "@/server/auth";
import { sendReset } from "@/server/account-access";
import { visitorKey } from "@/server/visitor";

/** "Change password": the same emailed link as "Forgot password", so it's always the address's owner who sets it. */
export async function emailMyPasswordLink(): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  try {
    return (await sendReset(user, await visitorKey()))
      ? { ok: `We've emailed a link to ${user.email}. It works for an hour.` }
      : { error: "We've sent you a few of these already. Check your email, or try again in an hour." };
  } catch (err) {
    console.error("[reset] link not sent", err instanceof Error ? err.message : err);
    return { error: "We couldn't send the email. Try again in a minute." };
  }
}
