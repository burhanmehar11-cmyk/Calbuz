import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import guideSitemap from "@/app/(public)/help/sitemap";
import { guides } from "./guides";
import { isValidBusinessSlug } from "./slug";
import { pageMetadata, siteUrl } from "./seo";

describe("public search pages", () => {
  it("advertises both maps and keeps customer and private routes out", () => {
    expect(robots().sitemap).toEqual([siteUrl("/sitemap.xml"), siteUrl("/help/sitemap.xml")]);
    const urls = [...sitemap(), ...guideSitemap()].map(({ url }) => url);
    expect(new Set(urls).size).toBe(urls.length);
    for (const url of urls) {
      const { pathname } = new URL(url);
      expect(pathname).not.toMatch(/^\/(app|admin|api|onboarding|s|b)(\/|$)/);
      expect(isValidBusinessSlug(pathname.split("/")[1])).toBe(false);
    }
  });

  it("includes every guide once under its canonical URL and resolves related links", () => {
    const urls = guideSitemap().map(({ url }) => url);
    expect(urls).toHaveLength(guides.length);
    for (const { slug, title, description, related } of guides) {
      const metadata = pageMetadata(`/help/${slug}`, title, description, true);
      expect(urls).toContain(metadata.alternates?.canonical);
      for (const other of related) {
        expect(other).not.toBe(slug);
        expect(urls).toContain(siteUrl(`/help/${other}`));
      }
    }
  });
});
