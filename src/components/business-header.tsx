import Image from "next/image";
import type { Business } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { GoogleTag, type Conversion } from "./google-tag";
import { MetaPixel } from "./meta-pixel";

export function BusinessAvatar({ name, logoId, size = 56 }: { name: string; logoId?: string | null; size?: number }) {
  if (logoId) return (
    <Image src={`/api/logos/${logoId}`} unoptimized width={size} height={size} alt={`${name} logo`}
      className="shrink-0 rounded-[22%] border border-line bg-white object-contain p-0.5"
      style={{width:size,height:size}}/>
  );
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-brand font-bold text-on-brand"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

export function BusinessHeader({ business, compact = false }: { business: Business; compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <BusinessAvatar name={business.name} logoId={business.logoId} size={compact ? 40 : 56} />
      <div className="min-w-0">
        <p className={`${compact ? "text-base" : "text-xl"} truncate font-bold`}>{business.name}</p>
        {business.brandHeadline && <p className="text-sm font-semibold text-brand">{business.brandHeadline}</p>}
        {!compact && business.address ? <p className="truncate text-sm text-muted">{business.address}</p> : null}
      </div>
    </div>
  );
}

/** A public booking page: the business's colour, and its Google tag and Meta Pixel (Pro). */
export function Brand({ business, children, conversion }: { business: Business; children: React.ReactNode; conversion?: Conversion | null }) {
  const pro = hasPro(business);
  const tag = (
    <>
      {pro && business.gaMeasurementId ? <GoogleTag id={business.gaMeasurementId} conversion={conversion} /> : null}
      {pro && business.metaPixelId ? <MetaPixel id={business.metaPixelId} conversion={conversion} /> : null}
    </>
  );
  if (!business.brandColor) return <>{tag}{children}</>;
  const color = business.brandColor;
  return <div style={{
    "--color-brand": color, "--color-brand-dark": `color-mix(in srgb, ${color} 85%, black)`,
    "--color-on-brand": "white", "--color-tint": `color-mix(in srgb, ${color} 10%, white)`,
  } as React.CSSProperties}>{tag}{children}</div>;
}
