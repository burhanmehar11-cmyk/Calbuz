import { asc, and, eq } from "drizzle-orm";
import { hasPro, planTier } from "@/lib/access";
import { resolveDesign } from "@/lib/booking-design";
import { db } from "@/db";
import { staff } from "@/db/schema";
import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Clock, Gift, MapPin } from "lucide-react";
import { BusinessAvatar } from "@/components/business-avatar";
import { Brand, BusinessHeader } from "@/components/business-header";
import { PoweredBy } from "@/components/powered-by";
import { RatingLine, ReviewsSection } from "@/components/reviews";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import type { T } from "@/lib/i18n";
import { LANG_PARAM } from "@/lib/i18n/cookie";
import { priceLabel, taxFor } from "@/lib/tax";
import { DEFAULT_TEMPLATES, renderTemplate, waLink } from "@/lib/whatsapp";
import { assistantOpen } from "@/server/ai/assistant";
import { clientMetadata } from "@/server/client-metadata";
import { mainLanguage, pageLanguage, pageWords } from "@/server/page-language";
import { getActiveServices, getBusinessBySlug } from "@/server/public";
import { publicReviews } from "@/server/reviews";
import { BookingThemeFooter } from "@/components/booking-footer";
import { Assistant } from "./assistant";

export async function generateMetadata({ params }: PageProps<"/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const business = await getBusinessBySlug(slug);
  if (!business) return { title: "Not found" };
  const t = pageWords(mainLanguage(business));
  return clientMetadata(business, {
    title: t("Book a time with {name}", { name: business.name }),
    description: business.description ?? t("Pick a service and time. Book {name} in seconds.", { name: business.name }),
    path: `/${business.slug}`,
  });
}

function shortLength(minutes: number, t: T) {
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  return !h ? t("{n} min", { n: m }) : m ? `${t.n(h, "{n} hr", "{n} hr")} ${t("{n} min", { n: m })}` : t.n(h, "{n} hr", "{n} hr");
}

async function BusinessPage({ params, searchParams }: PageProps<"/[slug]">) {
  const { slug } = await params;
  const business = await getBusinessBySlug(slug);
  if (!business) notFound();
  const t = await pageLanguage(business, { asked: (await searchParams)[LANG_PARAM] });
  const [services, reviews] = await Promise.all([getActiveServices(business), publicReviews(business)]);
  const design = resolveDesign(business.bookingDesign, planTier(business));
  const team = design.showTeam
    ? await db
        .select({ id: staff.id, name: staff.name, slug: staff.slug })
        .from(staff)
        .where(and(eq(staff.businessId, business.id), eq(staff.active, true)))
        .orderBy(asc(staff.sortOrder), asc(staff.name))
    : [];
  const assistant =
    services.length > 0 && (await assistantOpen(business)) ? <Assistant slug={business.slug} business={business.name} timeZone={business.timezone} /> : null;
  const wide = design.template.wide;
  const grid = design.layout === "grid";

  const askLink = business.whatsappNumber
    ? waLink(
        renderTemplate(DEFAULT_TEMPLATES[business.defaultLanguage].client_question, { service: "a booking" }),
        business.whatsappNumber,
      )
    : null;

  const intro = (
    <>
      {design.cover !== "none" ? (
        <div className="skin-cover mb-5" data-cover={design.cover} data-testid="booking-cover" aria-hidden="true" />
      ) : null}
      <BusinessHeader business={business} />
      {reviews ? <p className="mt-3"><RatingLine rating={reviews.rating} href="#reviews" /></p> : null}
      {business.description ? <p className="mt-4 text-[15px] text-muted" dir="auto">{business.description}</p> : null}
    </>
  );

  const contact = (
    <div className="mt-8 space-y-3">
      {askLink ? (
        <a href={askLink} target="_blank" rel="noopener noreferrer" className="btn-whatsapp w-full">
          <WhatsAppIcon /> {t("Chat on WhatsApp")}
        </a>
      ) : null}
      {business.address ? (
        <a
          href={business.mapsUrl ?? `https://maps.google.com/?q=${encodeURIComponent(business.address)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-start gap-2 text-sm text-muted hover:text-brand"
        >
          <MapPin size={16} className="mt-0.5 shrink-0" /> {business.address}
        </a>
      ) : null}
    </div>
  );

  const teamSection =
    team.length > 0 ? (
      <section className="mt-8" data-testid="booking-team">
        <h2 className="mb-3 text-lg font-bold">{t("Meet the team")}</h2>
        <ul className="grid grid-cols-2 gap-3">
          {team.map((m) => (
            <li key={m.id}>
              {m.slug ? (
                <Link href={`/${business.slug}/with/${m.slug}`} className="card flex items-center gap-3 p-3 transition-colors hover:border-brand">
                  <BusinessAvatar name={m.name} size={40} />
                  <span className="min-w-0 truncate font-semibold">{m.name}</span>
                </Link>
              ) : (
                <span className="card flex items-center gap-3 p-3">
                  <BusinessAvatar name={m.name} size={40} />
                  <span className="min-w-0 truncate font-semibold">{m.name}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  const list = (
    <>
      <h1 className="mt-8 mb-3 text-lg font-bold skin-title">{t("Pick a service")}</h1>
      {services.length === 0 ? (
        <p className="card p-5 text-muted">{t("No services are open for booking yet. Please check back soon.")}</p>
      ) : (
        <ul className={grid ? "grid gap-3 sm:grid-cols-2" : "space-y-3"} data-testid="service-list">
          {services.map((s) => (
            <li key={s.id}>
              <Link
                href={`/${business.slug}/${s.slug}`}
                className={`card flex h-full gap-3 p-4 transition-colors hover:border-brand ${grid ? "flex-col" : "items-center"}`}
              >
                <span
                  className={grid ? "h-1.5 w-12 shrink-0 rounded-full" : "h-12 w-1.5 shrink-0 rounded-full"}
                  style={{ background: s.color }}
                />
                <span className="min-w-0 flex-1">
                  <span className={`block font-bold ${grid ? "text-lg" : ""}`}>{s.name}</span>
                  {grid && s.description ? (
                    <span className="mt-1 line-clamp-2 block text-sm text-muted" dir="auto">{s.description}</span>
                  ) : null}
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                    <span className="inline-flex items-center gap-1">
                      <Clock size={14} /> {shortLength(s.durationMinutes, t)}{s.kind === "package" ? ` × ${t.n(s.sessionsCount ?? 1, "{n} session", "{n} sessions")}` : ""}
                    </span>
                    <span className="font-semibold text-ink">
                      {priceLabel(s.priceMinor, business.currency, taxFor(business, s), t)}
                    </span>
                    {s.depositMinor > 0 ? (
                      <span className="badge bg-accent/15 text-ink">
                        {t("Deposit {amount}", { amount: t.money(s.depositMinor, business.currency) })}
                      </span>
                    ) : null}
                    {s.kind === "group" ? <span className="badge bg-tint text-brand">{t.n(s.capacity, "Group · {n} seat", "Group · {n} seats")}</span> : null}
                  </span>
                </span>
                {grid ? (
                  <span className="inline-flex items-center gap-1 text-sm font-bold text-brand">
                    {t("Book")} <ChevronRight className="rtl:rotate-180" size={16} />
                  </span>
                ) : (
                  <ChevronRight className="shrink-0 text-muted rtl:rotate-180" size={20} />
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {business.giftCards?.selling ? (
        <Link href={`/${business.slug}/buy/gift-card`} className="card mt-3 flex items-center gap-3 p-4 transition-colors hover:border-brand" data-testid="gift-link">
          <Gift size={22} className="shrink-0 text-brand" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-bold">{t("Gift cards")}</span>
            <span className="block text-sm text-muted">{t("Give someone a visit. They pick the service and the time.")}</span>
          </span>
          <ChevronRight className="shrink-0 text-muted rtl:rotate-180" size={20} aria-hidden />
        </Link>
      ) : null}
    </>
  );

  const said = reviews ? <ReviewsSection data={reviews} business={business} /> : null;

  return (
    <main className={`mx-auto px-4 py-8 ${wide ? "max-w-5xl" : grid ? "max-w-3xl" : "max-w-lg"}`}>
      <Brand business={business} t={t} tags>
        {wide ? (
          <div className="grid gap-8 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <aside className="md:sticky md:top-8 md:self-start">
              {intro}
              {teamSection}
              {contact}
            </aside>
            {/* Not in the side column: it is sticky, and a long chat would push the text box out of reach. */}
            <div className="md:[&>:first-child]:mt-0">
              {assistant}
              {list}
              {said}
            </div>
          </div>
        ) : (
          <>
            {intro}
            {assistant}
            {list}
            {teamSection}
            {said}
            {contact}
          </>
        )}
        <PoweredBy show={!hasPro(business)} />
      </Brand>
      <BookingThemeFooter />
    </main>
  );
}

export default function Page({ params, searchParams }: PageProps<"/[slug]">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-lg px-4 py-8">
          <div className="h-64 animate-pulse rounded-[12px] bg-surface/60" />
        </main>
      }
    >
      <BusinessPage params={params} searchParams={searchParams} />
    </Suspense>
  );
}
