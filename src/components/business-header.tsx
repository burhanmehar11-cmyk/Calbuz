import Image from "next/image";
import type { Business } from "@/db/schema";
import type { T } from "@/lib/i18n";
import { hasPro, planTier } from "@/lib/access";
import { resolveDesign, skinProps } from "@/lib/booking-design";
import { languagesOf, pageMessages } from "@/server/page-language";
import { CleanAddress } from "./booking-tags";
import { Clarity } from "./clarity";
import { GoogleTag } from "./google-tag";
import { LangProvider } from "./lang";
import { LanguageSwitch, PageLanguage } from "./language-switch";
import { MetaPixel } from "./meta-pixel";

export function BusinessAvatar({ name, logoId, size = 56 }: { name: string; logoId?: string | null; size?: number }) {
  if (logoId) return (
    <Image src={`/api/logos/${logoId}`} unoptimized width={size} height={size} alt={name}
      className="shrink-0 rounded-[22%] border border-line bg-white object-contain p-0.5"
      style={{width:size,height:size}}/>
  );
  // From words, not signs: "Glow & Go" is GG.
  const words = name.split(/\s+/).map((w) => w.match(/[\p{L}\p{N}]/u)?.[0]).filter(Boolean);
  const initials = words.slice(0, 2).join("").toUpperCase() || [...name.trim()][0];
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-brand font-bold text-on-brand"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

export function BusinessHeader({ business, compact = false }: { business: Business; compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <BusinessAvatar name={business.name} logoId={business.logoId} size={compact ? 40 : 56} />
      <div className="min-w-0">
        <p className={`${compact ? "text-base" : "text-xl"} truncate font-bold`}>{business.name}</p>
        {business.brandHeadline && <p className="text-sm font-semibold text-brand">{business.brandHeadline}</p>}
        {!compact && business.address ? <p className="truncate text-sm text-muted">{business.address}</p> : null}
      </div>
    </div>
  );
}

/**
 * A page a business's clients open, in its template and colour. `tags` is only for pages anyone may open, never for a
 * client's private link: there the business's own Google tag and Meta Pixel run (Pro), or CalBuz's Clarity (Free).
 * See booking-tags.tsx. `t` is the page's language; without it the page is in English. Visitors can change it when the
 * business offers more than one, except on a page that is `fixed` to its own, like an invoice.
 */
export function Brand({ business, children, tags = false, t, fixed = false }: {
  business: Business;
  children: React.ReactNode;
  tags?: boolean;
  t?: T;
  fixed?: boolean;
}) {
  const pro = hasPro(business);
  const design = resolveDesign(business.bookingDesign, planTier(business));
  const lang = t?.lang ?? "en";
  const offered = t && !fixed ? languagesOf(business) : [];
  return (
    <div {...skinProps(design, business.brandColor)} data-skin-page="" lang={lang} dir={t?.dir ?? "ltr"}>
      <PageLanguage lang={lang} />
      <div className="booking-skin-bg" aria-hidden="true" />
      {tags ? (
        <CleanAddress>
          {pro && business.gaMeasurementId ? <GoogleTag id={business.gaMeasurementId} /> : null}
          {pro && business.metaPixelId ? <MetaPixel id={business.metaPixelId} /> : null}
          {pro ? null : <Clarity />}
        </CleanAddress>
      ) : null}
      {offered.length > 1 ? <LanguageSwitch lang={lang} offered={offered} /> : null}
      <LangProvider lang={lang} messages={pageMessages(lang)}>{children}</LangProvider>
    </div>
  );
}
