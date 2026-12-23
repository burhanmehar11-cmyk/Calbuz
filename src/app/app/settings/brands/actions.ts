"use server";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { businesses, users } from "@/db/schema";
import { setupBusinessDefaults } from "@/db/defaults";
import { isValidBusinessSlug, slugify } from "@/lib/slug";
import { dateKeyInZone } from "@/lib/time";
import { recordEventSafe } from "@/server/activity";
import { requireBusiness, requireUser, WORKSPACE_COOKIE } from "@/server/auth";
import { brandRoom, listBrands } from "@/server/brands";
import { screenIdentity } from "@/server/workspace-safety";

export type BrandState = { error?: string; fields?: Record<string, string> } | undefined;

async function pick(id: string) {
  (await cookies()).set(WORKSPACE_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 400 * 86_400 });
}

/** Opens another of the owner's brands in the app. */
export async function switchBrand(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  const own = z.uuid().safeParse(id).success
    ? await db.query.businesses.findFirst({ where: and(eq(businesses.id, id), eq(businesses.ownerId, user.id)), columns: { id: true } })
    : null;
  if (own) await pick(own.id);
  redirect("/app");
}

const schema = z.object({
  name: z.string().trim().min(2, "Please enter the brand's name.").max(80),
  slug: z.string().trim().toLowerCase().max(60).optional(),
});

/** A new brand: its own booking page, services, team and settings, on the main workspace's plan. */
export async function createBrand(_: BrandState, fd: FormData): Promise<BrandState> {
  const { user, business: current } = await requireBusiness();
  const fields = { name: String(fd.get("name") ?? ""), slug: String(fd.get("slug") ?? "") };
  const parsed = schema.safeParse(fields);
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  const slug = slugify(parsed.data.slug || parsed.data.name);
  const unsafe = await screenIdentity({ ownerId: user.id }, "workspace", parsed.data.name, parsed.data.slug ?? "", slug);
  if (unsafe) return { ...unsafe, fields };
  if (!isValidBusinessSlug(slug)) return { error: "Pick a link name with 3–48 letters, numbers or dashes.", fields };
  if (await db.query.businesses.findFirst({ where: eq(businesses.slug, slug), columns: { id: true } }))
    return { error: `calbuz.com/${slug} is taken. Try another link name.`, fields };

  const created = await db.transaction(async (tx) => {
    // One at a time per owner, so the limit holds under double submits.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for("update");
    const room = brandRoom(await listBrands(user.id));
    if (!room.ok) return room.reason;
    const [b] = await tx
      .insert(businesses)
      .values({
        ownerId: user.id,
        brandOf: room.main.id,
        plan: room.main.plan,
        name: parsed.data.name,
        slug,
        country: current.country,
        timezone: current.timezone,
        currency: current.currency,
        defaultLanguage: current.defaultLanguage,
        contactMode: current.contactMode,
        whatsappNumber: current.whatsappNumber,
        fridayBreakEnabled: current.fridayBreakEnabled,
      })
      .returning();
    await setupBusinessDefaults(tx, b.id, dateKeyInZone(new Date(), b.timezone), b.country);
    return b;
  });
  if (created === "team") return { error: "Several brands come with the Team plan.", fields };
  if (created === "limit") return { error: "You have the most brands one login can hold.", fields };
  await recordEventSafe({
    key: "workspace.brand_created",
    category: "customer",
    businessId: created.id,
    actor: { type: "user", id: user.id },
    target: { type: "workspace", id: created.id },
    channel: "web",
    result: "ok",
    metadata: { main: created.brandOf },
  });
  await pick(created.id);
  redirect("/app/services/new?welcome=1");
}
