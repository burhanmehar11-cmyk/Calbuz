"use client";

import { createContext, use, useMemo } from "react";
import { en, translator, type Lang, type Messages, type T } from "@/lib/i18n";

const Texts = createContext<T>(en);

/** Gives a client page's interactive parts its language. English needs no `messages`. */
export function LangProvider({ lang, messages, children }: { lang: Lang; messages: Messages; children: React.ReactNode }) {
  const t = useMemo(() => translator(lang, messages), [lang, messages]);
  return <Texts value={t}>{children}</Texts>;
}

/** The page's language, in English outside a client page. */
export const useT = () => use(Texts);
