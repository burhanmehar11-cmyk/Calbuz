"use server";
import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { db } from "@/db";
import { businesses, staff } from "@/db/schema";
import { requireBusiness } from "@/server/auth";
import { hasTeam } from "@/lib/access";
import { randomToken, sha256 } from "@/lib/password";

export async function changeRotation(fd: FormData) {
  const { business } = await requireBusiness();
  if (!hasTeam(business)) return;
  await db
    .update(businesses)
    .set({ roundRobin: fd.has("rotation") })
    .where(eq(businesses.id, business.id));
  refresh();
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
