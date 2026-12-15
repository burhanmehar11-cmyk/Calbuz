import type { MetadataRoute } from "next";
import { collections, posts } from "@/lib/blog";
import { siteUrl } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const latest = posts.reduce((m, p) => (p.date > m ? p.date : m), "");
  return [
    ...Object.keys(collections).map((slug) => ({ url: siteUrl(`/blog/${slug}`), lastModified: latest, changeFrequency: "weekly" as const })),
    ...posts.map(({ slug, date }) => ({
      url: siteUrl(`/blog/${slug}`),
      lastModified: date,
      priority: 0.6,
      images: [siteUrl(`/blog/${slug}.png`)],
    })),
  ];
}
