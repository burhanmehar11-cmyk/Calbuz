"use server";

import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { businesses, businessLogos } from "@/db/schema";
import { requireBusiness } from "@/server/auth";

export async function updateLogo(_: unknown, fd: FormData) {
  const { business } = await requireBusiness();
  const remove = fd.get("action") === "remove";
  let image: Buffer | undefined;
  if (!remove) {
    const file = fd.get("logo");
    if (!(file instanceof File) || !file.size || file.size > 2 * 1024 * 1024)
      return { error: "Choose a JPG, PNG or WebP image up to 2 MB." };
    try {
      const input = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 16_000_000, failOn: "warning" });
      const { format, pages } = await input.metadata();
      if (!["jpeg", "png", "webp"].includes(format) || (pages ?? 1) > 1)
        return { error: "Use a still JPG, PNG or WebP image." };
      // Re-encode pixels only, without original EXIF/location metadata or filename.
      image = await input
        .rotate()
        .resize(320, 320, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 90 })
        .toBuffer();
    } catch {
      return { error: "Could not read that image. Try a JPG, PNG or WebP under 16 megapixels." };
    }
  }

  await db.transaction(async (tx) => {
    const logoId = image ? randomUUID() : null;
    await tx.update(businesses).set({ logoId }).where(eq(businesses.id, business.id));
    if (image && logoId) {
      await tx
        .insert(businessLogos)
        .values({ id: logoId, businessId: business.id, image })
        .onConflictDoUpdate({ target: businessLogos.businessId, set: { id: logoId, image } });
    } else {
      await tx.delete(businessLogos).where(eq(businessLogos.businessId, business.id));
    }
  });
  revalidatePath("/app", "layout");
  revalidatePath("/" + business.slug, "layout");
  return { ok: remove ? "Logo removed." : "Logo saved." };
}
