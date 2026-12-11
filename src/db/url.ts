/**
 * The Postgres connection string. DATABASE_URL first; then the names Vercel's
 * database integrations create, with or without a custom prefix
 * (POSTGRES_URL, STORAGE_DATABASE_URL, ...). Pooled URLs win over
 * *_UNPOOLED / *_NON_POOLING ones, which are not matched.
 */
export function resolveDatabaseUrl(env: Record<string, string | undefined> = process.env): string | null {
  const clean = (v: string | undefined) => v?.trim().replace(/^["']|["']$/g, "").trim() || null;
  for (const name of ["DATABASE_URL", "POSTGRES_URL"]) {
    const value = clean(env[name]);
    if (value) return value;
  }
  const prefixed = Object.keys(env)
    .filter((name) => /^[A-Z0-9_]+_(DATABASE_URL|POSTGRES_URL)$/.test(name))
    .sort();
  for (const name of prefixed) {
    const value = clean(env[name]);
    if (value && /^postgres(ql)?:\/\//.test(value)) return value;
  }
  return null;
}
