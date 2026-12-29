import "server-only";
import { createHash } from "node:crypto";
import type { Metadata } from "next";
import type { Business } from "@/db/schema";
import { dashboardTab } from "@/lib/dashboard-brand";
import { siteUrl } from "@/lib/seo";
import { whiteLabel } from "@/lib/white-label";
import { clientUrl, bookingPageUrl } from "./messages";
import { mainLanguage, pageWords } from "./page-language";
import { getBusinessBySlug } from "./public";

type BrandBits = Pick<Business, "slug" | "name" | "logoId" | "brandColor" | "brandHeadline">;

/** Changes with anything the pictures show, so phones and chat apps fetch the new one. */
export const brandVersion = (b: BrandBits) =>
  createHash("sha256").update(JSON.stringify([1, b.name, b.logoId, b.brandColor, b.brandHeadline])).digest("hex").slice(0, 12);

export const BRAND_IMAGES = { icon: [192, 192], "touch-icon": [180, 180], share: [1200, 630] } as const;
export type BrandImage = keyof typeof BRAND_IMAGES;
/** src/app/api/brand/[slug]/[image]/route.tsx */
export const brandImagePath = (b: BrandBits, image: BrandImage) => `/api/brand/${b.slug}/${image}?v=${brandVersion(b)}`;

type ClientPage = {
  title: string;
  description?: string;
  /** The page's public path. Leave out for private links, which get no canonical address. */
  path?: string;
  robots?: Metadata["robots"];
  referrer?: Metadata["referrer"];
};

/**
 * Metadata for every page a business's clients open. On Pro (white label) the browser tab, home screen
 * icon and link previews are the business's own; on Free they stay CalBuz's.
 */
export function clientMetadata(b: Business, page: ClientPage): Metadata {
  const { title, description, path, robots, referrer } = page;
  const url = path === undefined ? undefined : path === `/${b.slug}` ? bookingPageUrl(b) : clientUrl(b, path);
  const shared: Metadata = {
    description, robots, referrer,
    // CalBuz's app file is for owners: with it, a booking page saved to a home screen would open the dashboard.
    manifest: null,
    ...(url ? { alternates: { canonical: url } } : {}),
  };
  if (!whiteLabel(b)) return { ...shared, title, openGraph: { title, description, siteName: "CalBuz", url, images: [siteUrl("/opengraph-image.png")] } };

  const own = title.includes(b.name) ? title : `${title} · ${b.name}`;
  const [width, height] = BRAND_IMAGES.share;
  const picture = { url: clientUrl(b, brandImagePath(b, "share")), width, height, alt: b.name };
  return {
    ...shared,
    title: { absolute: own },
    applicationName: b.name,
    appleWebApp: { title: b.name },
    // CalBuz's site ownership checks.
    verification: {},
    icons: {
      icon: { url: clientUrl(b, brandImagePath(b, "icon")), type: "image/png", sizes: "192x192" },
      apple: { url: clientUrl(b, brandImagePath(b, "touch-icon")), type: "image/png", sizes: "180x180" },
    },
    openGraph: { type: "website", title: own, description, siteName: b.name, url, images: [picture] },
    twitter: { card: "summary_large_image", title: own, description, images: [picture] },
  };
}

/** Metadata for the dashboard and staff schedules: the business's own browser tab when it chose that (Team). */
export const dashboardMetadata = (b: Business | null): Metadata => (b?.dashboardBrand ? dashboardTab(b.name, brandImagePath(b, "icon")) : {});

/** A page that isn't there: still in the business's look when the business itself is. */
export async function missingPage(slug: string): Promise<Metadata> {
  const business = await getBusinessBySlug(slug);
  return business ? clientMetadata(business, { title: pageWords(mainLanguage(business))("Not found"), robots: { index: false } }) : { title: "Not found" };
}
