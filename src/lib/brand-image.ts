/** Helpers for the pictures white label makes for a business: its icon and its link preview. */

/**
 * The part of a name our image renderer can draw: Latin letters, digits and common punctuation.
 * It can't shape Arabic, Urdu, Hindi and the like, or draw emoji, so for those names the picture
 * shows the logo or a calendar sign without words rather than broken text.
 */
export function drawableName(name: string): string | null {
  const plain = name.replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, "").replace(/\s+/g, " ").trim();
  return plain && /^[\p{Script=Latin}\p{N}\p{P}\p{Sc}\p{Zs}+|°™®©]+$/u.test(plain) && /[\p{L}\p{N}]/u.test(plain) ? plain : null;
}

/** Up to two initials, or null when the name can't be drawn. */
export function drawableInitials(name: string): string | null {
  const words = drawableName(name)?.split(" ").map((w) => w.match(/[\p{L}\p{N}]/u)?.[0]).filter((c) => c !== undefined);
  return words?.length ? words.slice(0, 2).join("").toUpperCase() : null;
}
