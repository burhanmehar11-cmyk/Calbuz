"use server";
import { screenIdentity } from "@/server/workspace-safety";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { routingForms } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { cleanSpec, type RoutingSpec } from "@/lib/routing";
import { slugify } from "@/lib/slug";
import { requireBusiness } from "@/server/auth";
import { routingTargets } from "@/server/routing";

const known = async (businessId: string) => {
  const t = await routingTargets(businessId);
  return { serviceIds: new Set(t.services.map((s) => s.id)), staffIds: new Set(t.staff.map((p) => p.id)) };
};

async function freeSlug(businessId: string, base: string) {
  const root = slugify(base) || "form";
  for (let i = 0; i < 50; i++) {
    const slug = i ? `${root}-${i + 1}` : root;
    const [hit] = await db
      .select({ id: routingForms.id })
      .from(routingForms)
      .where(and(eq(routingForms.businessId, businessId), eq(routingForms.slug, slug)));
    if (!hit) return slug;
  }
  return `${root}-${Date.now().toString(36)}`;
}

/** A starter form: name, email and "what do you need?", one route per service. */
export async function createRoutingForm(_: unknown, fd: FormData): Promise<{ error?: string }> {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return { error: "Routing forms are on Pro and Team." };
  const title = String(fd.get("title") ?? "").trim().slice(0, 120);
  if (!title) return { error: "Give the form a title." };
  const unsafe = await screenIdentity(business, "routing", title);
  if (unsafe) return unsafe;
  const { services } = await routingTargets(business.id);
  const open = services.filter((s) => s.active).slice(0, 6);
  if (open.length === 0) return { error: "Add a service first, so the form has somewhere to send people." };
  const spec: RoutingSpec = {
    questions: [
      { id: "name", label: "Your name", type: "name", options: [], required: true },
      { id: "email", label: "Your email", type: "email", options: [], required: true },
      ...(open.length > 1
        ? [{ id: "need", label: "What can we help you with?", type: "choice" as const, options: open.map((s) => s.name), required: true }]
        : []),
    ],
    rules: open.length > 1 ? open.map((s) => ({ questionId: "need", op: "is" as const, value: s.name, to: { kind: "service" as const, serviceId: s.id, staffId: null } })) : [],
    fallback: { kind: "service", serviceId: open[0].id, staffId: null },
  };
  const [row] = await db
    .insert(routingForms)
    .values({ businessId: business.id, slug: await freeSlug(business.id, title), title, ...spec })
    .returning({ id: routingForms.id });
  redirect(`/app/routing/${row.id}`);
}

export async function saveRoutingForm(id: string, _: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return { error: "Routing forms are on Pro and Team." };
  const title = String(fd.get("title") ?? "").trim().slice(0, 120);
  if (!title) return { error: "Give the form a title." };
  const slug = slugify(String(fd.get("slug") ?? ""));
  const unsafe = await screenIdentity(business, "routing", title, slug);
  if (unsafe) return unsafe;
  if (!slug) return { error: "Choose a link name with letters or numbers." };
  let raw: unknown;
  try {
    raw = JSON.parse(String(fd.get("spec") ?? "{}"));
  } catch {
    return { error: "Something went wrong reading the form. Reload and try again." };
  }
  const r = cleanSpec(raw, await known(business.id));
  if ("error" in r) return r;
  const [clash] = await db
    .select({ id: routingForms.id })
    .from(routingForms)
    .where(and(eq(routingForms.businessId, business.id), eq(routingForms.slug, slug)));
  if (clash && clash.id !== id) return { error: "Another form already uses that link." };
  const updated = await db
    .update(routingForms)
    .set({ title, slug, intro: String(fd.get("intro") ?? "").trim().slice(0, 600) || null, active: fd.has("active"), ...r.spec })
    .where(and(eq(routingForms.businessId, business.id), eq(routingForms.id, id)))
    .returning({ id: routingForms.id });
  if (!updated.length) return { error: "This form no longer exists." };
  refresh();
  return { ok: "Saved." };
}

export async function deleteRoutingForm(id: string) {
  const { business } = await requireBusiness();
  await db.delete(routingForms).where(and(eq(routingForms.businessId, business.id), eq(routingForms.id, id)));
  redirect("/app/routing");
}
