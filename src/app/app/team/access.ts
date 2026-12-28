"use server";
import { screenIdentity } from "@/server/workspace-safety";
import { and, eq, ne } from "drizzle-orm";
import { refresh } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { businesses, staff } from "@/db/schema";
import { requireBusiness } from "@/server/auth";
import { checkWaitlistSafe } from "@/server/waitlist";
import { hasTeam } from "@/lib/access";
import { randomToken, sha256 } from "@/lib/password";
import { slugify } from "@/lib/slug";

export async function changeRotation(fd: FormData) {
  const { business } = await requireBusiness();
  if (!hasTeam(business)) return;
  const choice = String(fd.get("rotation") ?? "off");
  // "on" is the old checkbox.
  const mode = choice === "balanced" ? "balanced" : choice === "rotate" || choice === "on" ? "rotate" : null;
  await db
    .update(businesses)
    .set({ roundRobin: mode !== null, ...(mode ? { roundRobinMode: mode } : {}) })
    .where(eq(businesses.id, business.id));
  refresh();
}

/** One person's booking preferences: priority, daily cap and personal link. */
export async function saveStaffSettings(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string } | undefined> {
  const { business } = await requireBusiness();
  if (!hasTeam(business)) return { error: "Team access required." };
  const id = String(fd.get("id") ?? "");
  const priority = Number(fd.get("priority"));
  if (![0, 1, 2].includes(priority)) return { error: "Choose a priority." };
  const capRaw = String(fd.get("maxPerDay") ?? "").trim();
  const maxPerDay = capRaw ? Number(capRaw) : null;
  if (maxPerDay !== null && (!Number.isInteger(maxPerDay) || maxPerDay < 1 || maxPerDay > 200)) {
    return { error: "Daily cap must be 1 to 200, or empty for no limit." };
  }
  const slug = slugify(String(fd.get("slug") ?? ""));
  if (!/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(slug)) return { error: "Use letters, numbers and dashes for the link." };
  const unsafe = await screenIdentity(business, "staff", slug);
  if (unsafe) return unsafe;
  const clash = await db.query.staff.findFirst({
    where: and(eq(staff.businessId, business.id), eq(staff.slug, slug), ne(staff.id, id)),
    columns: { id: true },
  });
  if (clash) return { error: "Someone on your team already uses that link." };
  const [person] = await db
    .update(staff)
    .set({ priority, maxPerDay, slug })
    .where(and(eq(staff.id, id), eq(staff.businessId, business.id)))
    .returning({ name: staff.name });
  if (!person) return { error: "Team member not found." };
  // A higher daily limit can open times for people on the waiting list.
  after(() => checkWaitlistSafe(business.id));
  refresh();
  return { ok: `Saved ${person.name}.` };
}

export async function staffAccess(_: unknown, fd: FormData) {
  const { business } = await requireBusiness();
  const role = String(fd.get("role"));
  const id = String(fd.get("person"));
  if (!hasTeam(business) || !["personal", "desk", "revoke"].includes(role)) return { error: "Team access required." };
  const code = randomToken();
  const revoke = role === "revoke";
  const [person] = await db
    .update(staff)
    .set({
      portalRole: revoke ? null : role,
      portalTokenHash: revoke ? null : sha256(code),
    })
    .where(and(eq(staff.id, id), eq(staff.businessId, business.id), eq(staff.active, true)))
    .returning({ name: staff.name });
  if (!person) return { error: "Select an active staff member." };
  refresh();
  return revoke
    ? { ok: "Access removed." }
    : { ok: `One-time invitation for ${person.name}. Share privately. Any previous access has been revoked.`, code };
}
