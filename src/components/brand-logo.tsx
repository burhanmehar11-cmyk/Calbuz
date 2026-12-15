import Image from "next/image";

/** Official logos in public/integrations (see the README there). */
export type Brand =
  | "google-calendar" | "google-meet" | "google-chat" | "google-analytics" | "outlook" | "microsoft-teams"
  | "zoom" | "slack" | "hubspot" | "mailchimp" | "stripe" | "paypal" | "whatsapp" | "meta"
  | "zapier" | "make" | "n8n" | "pipedream" | "webhooks" | "openai" | "claude";

const WIDE: Partial<Record<Brand, number>> = { pipedream: 5.12 };

export function BrandLogo({ brand, size = 24, className = "" }: { brand: Brand; size?: number; className?: string }) {
  const w = Math.round(size * (WIDE[brand] ?? 1));
  return <Image src={`/integrations/${brand}.svg`} alt="" width={w} height={size} className={`object-contain ${className}`} style={{ width: w, height: size }} />;
}

/** A white tile holding one or more logos, for cards and headings. */
export function BrandTile({ brands, size = 44 }: { brands: Brand[]; size?: number }) {
  const inner = brands.length > 1 ? Math.round(size * 0.36) : Math.round(size * 0.55);
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center gap-1 rounded-[12px] border border-line bg-white"
      style={{ height: size, minWidth: size, paddingInline: brands.length > 1 ? 8 : 0 }}
      aria-hidden
    >
      {brands.map((b) => <BrandLogo key={b} brand={b} size={inner} />)}
    </span>
  );
}
