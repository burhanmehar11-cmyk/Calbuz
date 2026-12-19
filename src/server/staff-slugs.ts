import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { slugify } from "@/lib/slug";

/** A slug for a person's booking link, unique within the business. */
export function uniqueStaffSlug(name: string, taken: Set<string>): string {
  const base = slugify(name).slice(0, 40) || "member";
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

/** Gives every person in the business without a booking link one. */
export async function ensureStaffSlugs(businessId: string): Promise<void> {
  const people = await db.select({ id: staff.id, name: staff.name, slug: staff.slug }).from(staff).where(eq(staff.businessId, businessId));
  const missing = people.filter((p) => !p.slug);
  if (!missing.length) return;
  const taken = new Set(people.map((p) => p.slug).filter((s): s is string => !!s));
  for (const p of missing) {
    const slug = uniqueStaffSlug(p.name, taken);
    taken.add(slug);
    try {
      await db.update(staff).set({ slug }).where(and(eq(staff.id, p.id), isNull(staff.slug)));
    } catch {
      // A parallel request took it; the next load picks another.
    }
  }
}
