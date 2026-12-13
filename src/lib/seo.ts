import type { Metadata } from "next";

// APP_URL may point at a deployment used for OAuth. Keep search links on the public domain.
export const siteOrigin = new URL(process.env.SITE_URL?.trim() || "https://www.calbuz.com").origin;

export function siteUrl(path: string) {
  return new URL(path, siteOrigin).href;
}

export function pageMetadata(path: string, title: string, description: string, article = false): Metadata {
  const url = siteUrl(path);
  const fullTitle = path === "/" ? title : `${title} · CalBuz`;
  return {
    title: { absolute: fullTitle },
    description,
    alternates: { canonical: url },
    openGraph: {
      type: article ? "article" : "website", siteName: "CalBuz", title: fullTitle, description, url,
      images: [siteUrl("/opengraph-image.png")],
    },
    twitter: { card: "summary_large_image", title: fullTitle, description, images: [siteUrl("/twitter-image.png")] },
  };
}
