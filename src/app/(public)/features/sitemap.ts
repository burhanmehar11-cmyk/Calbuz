import type { MetadataRoute } from "next";
import { features } from "@/lib/features";
import { siteUrl } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: siteUrl("/features"), changeFrequency: "monthly", priority: 0.8 },
    ...features.map(({ slug, image }) => ({ url: siteUrl(`/features/${slug}`), changeFrequency: "monthly" as const, priority: 0.7, images: [siteUrl(image)] })),
  ];
}
