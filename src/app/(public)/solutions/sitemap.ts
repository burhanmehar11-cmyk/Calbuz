import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";
import { solutions } from "@/lib/solutions";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: siteUrl("/solutions"), changeFrequency: "monthly", priority: 0.8 },
    ...solutions.map(({ slug }) => ({ url: siteUrl(`/solutions/${slug}`), changeFrequency: "monthly" as const, priority: 0.8 })),
  ];
}
