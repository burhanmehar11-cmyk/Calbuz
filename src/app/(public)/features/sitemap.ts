import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";
import { liveFeatures } from "@/server/site-content";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: siteUrl("/features"), changeFrequency: "monthly", priority: 0.8 },
    ...liveFeatures().map(({ slug, image }) => ({ url: siteUrl(`/features/${slug}`), changeFrequency: "monthly" as const, priority: 0.7, images: [siteUrl(image)] })),
  ];
}
