"use server";
import { screenIdentity } from "@/server/workspace-safety";
import { eq, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { db } from "@/db";
import { services } from "@/db/schema";
import { requireBusiness } from "@/server/auth";
import { parseServices } from "@/lib/import-services";
import { slugify } from "@/lib/slug";

export async function importServices(_: unknown, fd: FormData) {
  const { business } = await requireBusiness();
  let parsed;
  try {
    parsed = parseServices(String(fd.get("data")));
  } catch {
    return { error: "Check the file and try again." };
  }
  const unsafe = await screenIdentity(business, "service", ...parsed.flatMap(row => [row.name, row.description]));
  if (unsafe) return unsafe;
  const count = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${business.id}))`);
    const saved = await tx
      .select({ slug: services.slug, name: services.name })
      .from(services)
      .where(eq(services.businessId, business.id));
    const used = new Set(saved.map((s) => s.slug));
    const names = new Set(saved.map((s) => s.name.toLowerCase()));
    const drafts = [];
    for (const row of parsed) {
      if (names.has(row.name.toLowerCase())) continue;
      names.add(row.name.toLowerCase());
      const base = slugify(row.name) || "service";
      let slug = base;
      for (let n = 2; used.has(slug); n++) slug = base + "-" + n;
      used.add(slug);
      drafts.push({ ...row, slug, businessId: business.id, active: false, sortOrder: used.size });
    }
    if (drafts.length) await tx.insert(services).values(drafts);
    return drafts.length;
  });
  refresh();
  return {
    ok: `Imported ${count} hidden ${count === 1 ? "service" : "services"}. Skipped ${parsed.length - count} duplicate ${parsed.length - count === 1 ? "name" : "names"}. Review each service before publishing.`,
  };
}
