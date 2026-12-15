import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  // Allow crawlers to see the noindex directives on booking management links.
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/app$", "/app/", "/admin$", "/admin/", "/onboarding$", "/onboarding/"],
    },
    sitemap: [siteUrl("/sitemap.xml"), siteUrl("/help/sitemap.xml"), siteUrl("/blog/sitemap.xml"), siteUrl("/features/sitemap.xml"), siteUrl("/solutions/sitemap.xml")],
  };
}
