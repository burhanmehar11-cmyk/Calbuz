import type { MetadataRoute } from "next";
import { collections, posts } from "@/lib/blog";
import { siteUrl } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...Object.keys(collections).map((slug) => ({ url: siteUrl(`/blog/${slug}`) })),
    ...posts.map(({ slug }) => ({ url: siteUrl(`/blog/${slug}`) })),
  ];
}
