import "server-only";
import { cookies, headers } from "next/headers";
import type { Business } from "@/db/schema";
import { en, isLang, translator, type Lang, type Messages, type T } from "@/lib/i18n";
import { LANG_COOKIE } from "@/lib/i18n/cookie";
import ar from "@/lib/i18n/pages/ar.json";
import de from "@/lib/i18n/pages/de.json";
import es from "@/lib/i18n/pages/es.json";
import fr from "@/lib/i18n/pages/fr.json";
import it from "@/lib/i18n/pages/it.json";
import pt from "@/lib/i18n/pages/pt.json";
import ur from "@/lib/i18n/pages/ur.json";

const PAGES: Record<Lang, Messages> = { en: {}, es, fr, de, pt, it, ar, ur };
export const pageMessages = (lang: Lang) => PAGES[lang];

type Speaks = Pick<Business, "pageLanguages">;

/** The languages a business's pages come in, its main one first. Pass a business that went through effectiveBusiness. */
export function languagesOf(b: Speaks): Lang[] {
  const list = [...new Set(b.pageLanguages ?? [])].filter(isLang);
  return list.length ? list : ["en"];
}
export const mainLanguage = (b: Speaks): Lang => languagesOf(b)[0];
/** This one if the business still offers it, else its main one. */
export const offeredLanguage = (b: Speaks, lang: unknown): Lang => languagesOf(b).find((l) => l === lang) ?? mainLanguage(b);

const pages = new Map<Lang, T>();
/** The words for a page in this language. */
export function pageWords(lang: Lang): T {
  if (lang === "en") return en;
  if (!pages.has(lang)) pages.set(lang, translator(lang, PAGES[lang]));
  return pages.get(lang)!;
}

/** The first language of the browser that is offered: "es-MX,es;q=0.9,en;q=0.8" asks for es before en. */
export function browserLanguage(accept: string | null, offered: Lang[]): Lang | undefined {
  return (accept ?? "")
    .split(",")
    .map((part, i) => {
      const [tag, ...rest] = part.trim().toLowerCase().split(";");
      const q = Number(rest.find((r) => r.trim().startsWith("q="))?.split("=")[1] ?? 1);
      return { lang: tag.split("-")[0], q: Number.isNaN(q) ? 0 : q, i };
    })
    .filter((x) => x.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i)
    .map((x) => offered.find((l) => l === x.lang))
    .find((l) => l !== undefined);
}

/**
 * The language a visitor sees: the one in the link (`asked`), else the one they chose before, else the one their booking
 * was made in (`own`), else their browser's, else the business's main one. Only languages the business offers.
 */
export async function pageLanguage(business: Speaks, { asked, own }: { asked?: unknown; own?: string | null } = {}): Promise<T> {
  const offered = languagesOf(business);
  if (offered.length === 1) return pageWords(offered[0]);
  const pick = (lang: unknown) => offered.find((l) => l === lang);
  const lang = pick(asked) ?? pick((await cookies()).get(LANG_COOKIE)?.value) ?? pick(own) ?? browserLanguage((await headers()).get("accept-language"), offered);
  return pageWords(lang ?? offered[0]);
}
