import "server-only";

/** The owner-claim page exists only while ADMIN_BOOTSTRAP_TOKEN (24+ characters) is set. */
export function bootstrapEnabled(): boolean {
  return (process.env.ADMIN_BOOTSTRAP_TOKEN?.trim().length ?? 0) >= 24;
}
