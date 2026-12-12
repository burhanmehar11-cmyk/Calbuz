"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import { requireBusiness } from "@/server/auth";
import { adminEmails } from "@/server/staff";
import { billingPortal, startPlanCheckout, type CheckoutResult } from "@/server/billing";

const choice = z.object({ plan: z.enum(["pro", "team"]), interval: z.enum(["month", "year"]) });

/** Buys or switches plan: returns a Paddle checkout to open, or says the plan changed. */
export async function choosePlan(plan: string, interval: string): Promise<CheckoutResult> {
  const { user, business } = await requireBusiness();
  const parsed = choice.safeParse({ plan, interval });
  if (!parsed.success) return { error: "Choose a plan." };
  const result = await startPlanCheckout(business, user, parsed.data.plan, parsed.data.interval);
  if ("changed" in result) refresh();
  if ("error" in result) {
    // Paddle's own words help CalBuz's admins fix the setup; owners get the plain message.
    return adminEmails().has(user.email.toLowerCase()) && result.detail ? result : { error: result.error };
  }
  return result;
}

/** Paddle's customer portal: invoices, card, cancel. */
export async function openBillingPortal(): Promise<void> {
  const { business } = await requireBusiness();
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const url = await billingPortal(business, origin);
  redirect(url ?? "/app/settings/billing?portal=failed");
}
