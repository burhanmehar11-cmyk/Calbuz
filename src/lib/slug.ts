export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/** Slugs that would clash with app routes. */
export const RESERVED_SLUGS = new Set([
  "app", "api", "login", "signup", "logout", "forgot-password", "reset-password", "m", "b", "c", "g", "i", "p", "s", "w", "onboarding", "settings",
  "admin", "pricing", "features", "solutions", "about", "blog", "help", "support", "integrations", "developers", "docs", "terms", "privacy", "refunds", "unsubscribe", "_next", "static",
]);

export function isValidBusinessSlug(slug: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])?$/.test(slug) && !RESERVED_SLUGS.has(slug);
}
