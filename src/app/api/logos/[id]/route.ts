import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { businesses, businessLogos } from "@/db/schema";

export async function GET(request: Request, { params }: RouteContext<"/api/logos/[id]">) {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return new Response(null, { status: 404 });
  const [logo] = await db.select({ image: businessLogos.image }).from(businessLogos)
    .innerJoin(businesses, eq(businesses.id, businessLogos.businessId))
    .where(and(eq(businessLogos.id, id.data), isNull(businesses.suspendedAt))).limit(1);
  if (!logo) return new Response(null, { status: 404 });
  // Emails ask for a PNG: Outlook on Windows can't show WebP.
  const png = new URL(request.url).searchParams.get("format") === "png";
  const image = png ? await (await import("sharp")).default(logo.image).png().toBuffer() : logo.image;
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": png ? "image/png" : "image/webp",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=300, must-revalidate",
    },
  });
}
