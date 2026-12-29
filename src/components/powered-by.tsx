"use client";

import { useT } from "./lang";
import { LogoMark } from "./logo";

/** The Free plan's badge. On Pro and Team booking pages are white label: no badge. */
export function PoweredBy({ show }: { show: boolean }) {
  const t = useT();
  if (!show) return null;
  return (
    // Not a Link: our homepage has tags, and this may be a private page. See booking-tags.tsx.
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a href="/" className="mx-auto mt-10 flex w-fit items-center gap-2 text-xs text-muted hover:text-brand">
      <LogoMark size={24} /> {t("Booking by CalBuz")}
    </a>
  );
}
