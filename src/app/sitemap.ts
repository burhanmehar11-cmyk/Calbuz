import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    "/", "/pricing", "/features", "/blog", "/help", "/signup", "/login",
    "/support", "/integrations/zoom", "/privacy", "/terms", "/refunds",
  ].map((path) => ({ url: siteUrl(path) }));
}
