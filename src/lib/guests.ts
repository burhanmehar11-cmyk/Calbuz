/** Most guests a client can invite to one booking. */
export const MAX_GUESTS = 10;

const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i;

/**
 * Reads the "Invite guests" field: emails separated by commas, semicolons,
 * spaces or new lines. Lowercased, without duplicates or the client's own
 * address. Returns an error message for a bad address or too many.
 */
export function parseGuestEmails(raw: string, clientEmail?: string | null): string[] | { error: string } {
  const own = clientEmail?.trim().toLowerCase() ?? null;
  const out: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const email = part.trim().toLowerCase();
    if (!email) continue;
    if (!EMAIL.test(email) || email.length > 254) return { error: `Please check the guest email “${part.trim().slice(0, 60)}”.` };
    if (email === own || out.includes(email)) continue;
    out.push(email);
  }
  if (out.length > MAX_GUESTS) return { error: `You can invite up to ${MAX_GUESTS} guests.` };
  return out;
}
