import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";

const PAGES: [path: string, priority: number][] = [
  ["/", 1], ["/pricing", 0.9], ["/features", 0.8], ["/integrations", 0.7], ["/developers", 0.6], ["/solutions", 0.8], ["/blog", 0.7], ["/help", 0.7],
  ["/signup", 0.6], ["/support", 0.4], ["/integrations/zoom", 0.4], ["/privacy", 0.2], ["/terms", 0.2], ["/refunds", 0.2],
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map(([path, priority]) => ({ url: siteUrl(path), priority }));
}
