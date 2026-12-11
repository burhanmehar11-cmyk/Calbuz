/** Only same-site paths, so a sign-in link can't be used to bounce people elsewhere. */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  return next.slice(0, 300);
}
