import type { MetadataRoute } from "next";
import { guides } from "@/lib/guides";
import { siteUrl } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return guides.map(({ slug }) => ({ url: siteUrl(`/help/${slug}`) }));
}
