import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { db } from "@/db";
import { businessLogos, type Business } from "@/db/schema";
import { drawableInitials, drawableName } from "@/lib/brand-image";
import { mix, whiteLabel } from "@/lib/white-label";
import { BRAND_IMAGES, brandImagePath, brandVersion, type BrandImage } from "@/server/client-metadata";
import { getBusinessBySlug } from "@/server/public";

const DEFAULT_COLOR = "#3B35E1";

async function logoData(b: Business): Promise<string | null> {
  if (!b.logoId) return null;
  const [row] = await db.select({ image: businessLogos.image }).from(businessLogos).where(eq(businessLogos.id, b.logoId)).limit(1);
  // The renderer reads PNG, not the WebP we store.
  return row ? `data:image/png;base64,${(await sharp(row.image).png().toBuffer()).toString("base64")}` : null;
}

/** The logo on white, else the initials (or a calendar sign) on the brand colour. */
function Tile({ size, radius, logo, name, color, invert = false }: { size: number; radius: number; logo: string | null; name: string; color: string; invert?: boolean }) {
  const initials = drawableInitials(name);
  const [back, front] = logo || invert ? ["#ffffff", color] : [color, "#ffffff"];
  return (
    <div style={{ width: size, height: size, borderRadius: radius, background: back, color: front, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
        <img src={logo} width={size * 0.86} height={size * 0.86} style={{ objectFit: "contain" }} />
      ) : initials ? (
        <div style={{ display: "flex", fontSize: size * (initials.length > 1 ? 0.44 : 0.54), letterSpacing: "-0.03em" }}>{initials}</div>
      ) : (
        <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none" stroke={front} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
        </svg>
      )}
    </div>
  );
}

function Share({ b, logo, color }: { b: Business; logo: string | null; color: string }) {
  const name = drawableName(b.name);
  const short = name && name.length > 60 ? `${name.slice(0, 58).trimEnd()}…` : name;
  const headline = b.brandHeadline ? drawableName(b.brandHeadline) : null;
  return (
    <div
      style={{
        width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 80, color: "#ffffff",
        backgroundColor: color, backgroundImage: `linear-gradient(135deg, ${color} 0%, ${mix(color, "#FFFFFF", 0.16)} 100%)`,
      }}
    >
      <Tile size={148} radius={38} logo={logo} name={b.name} color={color} invert />
      <div style={{ display: "flex", flexDirection: "column" }}>
        {short ? (
          <div style={{ display: "flex", fontSize: short.length > 36 ? 64 : short.length > 20 ? 80 : 104, lineHeight: 1.08, letterSpacing: "-0.03em" }}>{short}</div>
        ) : null}
        <div style={{ display: "flex", marginTop: 22, fontSize: 38, lineHeight: 1.3, opacity: 0.92 }}>{headline ?? "Book a time online"}</div>
      </div>
    </div>
  );
}

/**
 * White label pictures (Pro): the browser and home screen icon, and the preview shown when a booking
 * link is shared. The address carries a version, so each picture is drawn once and then cached.
 */
export async function GET(request: Request, { params }: RouteContext<"/api/brand/[slug]/[image]">) {
  const { slug, image } = await params;
  const b = await getBusinessBySlug(slug);
  if (!b || !whiteLabel(b) || !Object.hasOwn(BRAND_IMAGES, image)) return new Response(null, { status: 404 });
  const kind = image as BrandImage;
  if (new URL(request.url).searchParams.get("v") !== brandVersion(b)) {
    return new Response(null, { status: 307, headers: { Location: brandImagePath(b, kind), "Cache-Control": "public, max-age=300" } });
  }
  const [width, height] = BRAND_IMAGES[kind];
  const color = b.brandColor ?? DEFAULT_COLOR;
  const [logo, font] = await Promise.all([logoData(b), readFile(join(process.cwd(), "assets/DMSans-Bold.ttf"))]);
  // iPhones round home screen icons themselves and show transparent corners as black.
  const picture = kind === "share" ? <Share b={b} logo={logo} color={color} /> : <Tile size={width} radius={kind === "icon" ? 42 : 0} logo={logo} name={b.name} color={color} />;
  return new ImageResponse(picture, {
    width, height,
    fonts: [{ name: "DM Sans", data: font, weight: 700, style: "normal" }],
    headers: { "Cache-Control": "public, max-age=86400, s-maxage=604800", "X-Content-Type-Options": "nosniff" },
  });
}
