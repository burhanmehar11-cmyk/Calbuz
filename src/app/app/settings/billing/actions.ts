"use server";

import { beginTrial } from "@/server/trial";
import { revalidatePath, refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentSession, requireBusiness } from "@/server/auth";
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
  if ("declined" in result) return result;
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

/** A single card-free trial per workspace. Never change Paddle subscription state. */
export async function startTrial() {
  const current = await getCurrentSession();
  if (!current) redirect("/login");
  const destination = await beginTrial(current.user.id, current.session.id);
  if (destination === "/onboarding") redirect(destination);
  revalidatePath("/app", "layout");
}
