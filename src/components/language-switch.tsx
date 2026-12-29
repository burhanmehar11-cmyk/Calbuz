"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { Languages } from "lucide-react";
import { LANG_NAMES, type Lang } from "@/lib/i18n";
import { LANG_COOKIE, LANG_PARAM } from "@/lib/i18n/cookie";

function remember(lang: Lang) {
  // Inside another website's page, browsers only keep a cookie that says it stays with that website.
  const framed = window.self !== window.top;
  const scope = framed ? "; SameSite=None; Secure; Partitioned" : `; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=${365 * 24 * 60 * 60}${scope}`;
}

/** Visitors choose between the languages a business offers. */
export function LanguageSwitch({ lang, offered }: { lang: Lang; offered: Lang[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // A link that chose the language chose it for the next pages too.
  useEffect(() => {
    if (new URL(window.location.href).searchParams.get(LANG_PARAM) === lang) remember(lang);
  }, [lang]);
  return (
    <div className="mb-4 flex justify-end print:hidden">
      <label className="relative inline-flex items-center">
        <span className="sr-only">Language</span>
        <Languages size={16} className="pointer-events-none absolute start-3 text-muted" aria-hidden />
        <select
          className="min-h-10 cursor-pointer appearance-none rounded-full border border-line bg-surface ps-9 pe-4 text-sm font-semibold"
          value={lang}
          disabled={pending}
          data-testid="language"
          onChange={(e) => {
            remember(e.target.value as Lang);
            const url = new URL(window.location.href);
            const asked = url.searchParams.has(LANG_PARAM);
            url.searchParams.delete(LANG_PARAM);
            start(() => (asked ? router.replace(url.pathname + url.search + url.hash, { scroll: false }) : router.refresh()));
          }}
        >
          {offered.map((l) => <option key={l} value={l} lang={l}>{LANG_NAMES[l]}</option>)}
        </select>
      </label>
    </div>
  );
}

/** Tells the browser the language of the whole page, for screen readers and for "Translate this page?". */
export function PageLanguage({ lang }: { lang: Lang }) {
  useEffect(() => {
    const was = document.documentElement.lang;
    document.documentElement.lang = lang;
    return () => {
      document.documentElement.lang = was;
    };
  }, [lang]);
  return null;
}
