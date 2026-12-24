import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import guideSitemap from "@/app/(public)/help/sitemap";
import blogSitemap from "@/app/(public)/blog/sitemap";
import { collections, posts, postsFor } from "./blog";
import { guides } from "./guides";
import { features } from "./features";
import { solutions } from "./solutions";
import { isValidBusinessSlug } from "./slug";
import { pageMetadata, siteUrl } from "./seo";

describe("public search pages", () => {
  it("advertises the public maps and keeps customer and private routes out", () => {
    expect(robots().sitemap).toEqual([siteUrl("/sitemap.xml"), siteUrl("/help/sitemap.xml"), siteUrl("/blog/sitemap.xml"), siteUrl("/features/sitemap.xml"), siteUrl("/solutions/sitemap.xml")]);
    const urls = [...sitemap(), ...guideSitemap(), ...blogSitemap()].map(({ url }) => url);
    expect(new Set(urls).size).toBe(urls.length);
    for (const url of urls) {
      const { pathname } = new URL(url);
      expect(pathname).not.toMatch(/^\/(app|admin|api|onboarding|s|b)(\/|$)/);
      expect(isValidBusinessSlug(pathname.split("/")[1])).toBe(false);
    }
  });

  it("keeps topic archives populated and posts discoverable", () => {
    const urls = blogSitemap().map(({ url }) => url);
    for (const slug of Object.keys(collections)) {
      expect(postsFor(slug).length).toBeGreaterThan(1);
      expect(urls).toContain(siteUrl(`/blog/${slug}`));
    }
    for (const post of posts) {
      expect(urls).toContain(siteUrl(`/blog/${post.slug}`));
      expect(existsSync(`public/blog/${post.slug}.png`)).toBe(true);
      expect(post.slug).toMatch(/^[a-z0-9-]+$/);
      for (const { table } of post.sections) {
        if (!table) continue;
        for (const row of table.rows) expect(row).toHaveLength(table.columns.length);
      }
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

  it("keeps search titles short enough to show in full", () => {
    for (const page of [...posts, ...features, ...solutions, ...guides] as { slug: string; title: string; seoTitle?: string }[]) {
      expect(`${page.slug}: ${(page.seoTitle ?? page.title).length}`).toMatch(/: ([0-5]?\d|60)$/);
    }
  });
});
