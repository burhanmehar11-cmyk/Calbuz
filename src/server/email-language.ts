import "server-only";
import type { Business } from "@/db/schema";
import { en, translator, type Lang, type Messages, type T } from "@/lib/i18n";
import ar from "@/lib/i18n/emails/ar.json";
import de from "@/lib/i18n/emails/de.json";
import es from "@/lib/i18n/emails/es.json";
import fr from "@/lib/i18n/emails/fr.json";
import it from "@/lib/i18n/emails/it.json";
import pt from "@/lib/i18n/emails/pt.json";
import ur from "@/lib/i18n/emails/ur.json";
import { offeredLanguage } from "./page-language";

const EMAILS: Record<Exclude<Lang, "en">, Messages> = { es, fr, de, pt, it, ar, ur };
const words = new Map<Lang, T>();

/** The words of an email to a business's client: in the language of the page they used, else the business's main one. */
export function emailWords(business: Pick<Business, "pageLanguages">, used: string | null | undefined): T {
  const lang = offeredLanguage(business, used);
  if (lang === "en") return en;
  if (!words.has(lang)) words.set(lang, translator(lang, EMAILS[lang]));
  return words.get(lang)!;
}
