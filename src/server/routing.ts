import { and, count, desc, eq, inArray, max } from "drizzle-orm";
import { db } from "@/db";
import { routingForms, routingSubmissions, services, staff, type Business } from "@/db/schema";
import type { Answers, RoutingDestination, RoutingQuestion } from "@/lib/routing";

export type RoutingForm = typeof routingForms.$inferSelect;

export async function listRoutingForms(businessId: string) {
  return db
    .select({ form: routingForms, submissions: count(routingSubmissions.id), last: max(routingSubmissions.createdAt) })
    .from(routingForms)
    .leftJoin(routingSubmissions, eq(routingSubmissions.formId, routingForms.id))
    .where(eq(routingForms.businessId, businessId))
    .groupBy(routingForms.id)
    .orderBy(desc(routingForms.createdAt));
}

export async function getRoutingForm(businessId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [form] = await db
    .select()
    .from(routingForms)
    .where(and(eq(routingForms.businessId, businessId), eq(routingForms.id, id)));
  return form ?? null;
}

export async function publicRoutingForm(businessId: string, slug: string) {
  const [form] = await db
    .select()
    .from(routingForms)
    .where(and(eq(routingForms.businessId, businessId), eq(routingForms.slug, slug), eq(routingForms.active, true)));
  return form ?? null;
}

export async function recentSubmissions(formId: string, limit = 50) {
  return db
    .select()
    .from(routingSubmissions)
    .where(eq(routingSubmissions.formId, formId))
    .orderBy(desc(routingSubmissions.createdAt))
    .limit(limit);
}

/** The services and people a form can send visitors to. */
export async function routingTargets(businessId: string) {
  const [svc, people] = await Promise.all([
    db
      .select({ id: services.id, name: services.name, slug: services.slug, active: services.active })
      .from(services)
      .where(eq(services.businessId, businessId))
      .orderBy(services.sortOrder, services.name),
    db
      .select({ id: staff.id, name: staff.name, active: staff.active })
      .from(staff)
      .where(eq(staff.businessId, businessId))
      .orderBy(staff.sortOrder, staff.name),
  ]);
  return { services: svc, staff: people };
}

export type Resolved =
  | { kind: "service"; href: string; label: string }
  | { kind: "url"; href: string; label: string }
  | { kind: "message"; text: string; label: string };

/**
 * Turns a destination into somewhere to go. A service that was switched off or
 * deleted since the form was saved is skipped (null), so the caller can fall back.
 */
export async function resolveDestination(business: Business, to: RoutingDestination, questions: RoutingQuestion[], answers: Answers): Promise<Resolved | null> {
  if (to.kind === "url") return { kind: "url", href: to.url, label: `Website: ${new URL(to.url).host}` };
  if (to.kind === "message") return { kind: "message", text: to.text, label: "Message" };
  const ids = [to.staffId].filter((x): x is string => !!x);
  const [[svc], people] = await Promise.all([
    db
      .select({ slug: services.slug, name: services.name })
      .from(services)
      .where(and(eq(services.businessId, business.id), eq(services.id, to.serviceId), eq(services.active, true))),
    ids.length
      ? db.select({ id: staff.id, name: staff.name }).from(staff).where(and(eq(staff.businessId, business.id), inArray(staff.id, ids), eq(staff.active, true)))
      : Promise.resolve([] as { id: string; name: string }[]),
  ]);
  if (!svc) return null;
  const person = people[0];
  const q = new URLSearchParams();
  if (person) q.set("staff", person.id);
  // Carry the visitor's name and email into the booking form.
  const nameQ = questions.find((x) => x.type === "name");
  const emailQ = questions.find((x) => x.type === "email");
  if (nameQ && answers[nameQ.id]) q.set("name", answers[nameQ.id]);
  if (emailQ && answers[emailQ.id]) q.set("email", answers[emailQ.id]);
  const qs = q.toString();
  return {
    kind: "service",
    href: `/${business.slug}/${svc.slug}${qs ? `?${qs}` : ""}`,
    label: `${svc.name}${person ? ` with ${person.name}` : ""}`,
  };
}
