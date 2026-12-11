/** Masking for staff views: enough to recognise a record, not enough to contact or copy it. */

export function maskEmail(email: string | null | undefined): string {
  if (!email) return "—";
  const at = email.lastIndexOf("@");
  if (at < 1) return "•••";
  return `${email[0]}•••@${email.slice(at + 1)}`;
}

export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "—";
  const digits = phone.replace(/\D/g, "");
  return digits.length <= 4 ? "•••" : `•••${digits.slice(-3)}`;
}

/** First 8 characters of a UUID, for display beside the full id in a title. */
export function shortId(id: string): string {
  return id.slice(0, 8);
}

/** True for anything that looks like an email: such searches never go in a URL. */
export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+$/.test(value.trim());
}
