"use server";

import { redirect } from "next/navigation";
import { db } from "@/db";
import { routingSubmissions } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { SCRIPTED } from "@/lib/after-booking";
import { cleanAnswers, route } from "@/lib/routing";
import { getBusinessBySlug } from "@/server/public";
import { publicRoutingForm, resolveDestination } from "@/server/routing";

/** `to`: the page the answers lead to. */
export type RoutingState = { error?: string; message?: string; to?: string } | undefined;

export async function submitRouting(businessSlug: string, formSlug: string, _: RoutingState, fd: FormData): Promise<RoutingState> {
  const business = await getBusinessBySlug(businessSlug);
  const form = business && hasPro(business) ? await publicRoutingForm(business.id, formSlug) : null;
  if (!business || !form) return { error: "This form isn't available any more." };
  // Bots fill every field; people never see this one.
  if (String(fd.get("website") ?? "")) return { message: "Thanks!" };

  const parsed = cleanAnswers(form.questions, fd);
  if ("error" in parsed) return parsed;
  const { to } = route(form, parsed.answers);
  const target =
    (await resolveDestination(business, to, form.questions, parsed.answers)) ??
    (await resolveDestination(business, form.fallback, form.questions, parsed.answers));

  await db.insert(routingSubmissions).values({
    formId: form.id,
    answers: parsed.answers,
    destination: target?.label ?? "No open service",
  });

  if (!target) return { message: `Thanks! ${business.name} will be in touch.` };
  if (target.kind === "message") return { message: target.text };
  // The form opens it as a new document: the address can hold their name and email. See booking-tags.tsx.
  if (!fd.has(SCRIPTED)) redirect(target.href);
  return { to: target.href };
}
