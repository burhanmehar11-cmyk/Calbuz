import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BadgeCheck, ChevronRight, Clock } from "lucide-react";
import { db } from "@/db";
import { hasPro } from "@/lib/access";
import { memberPrice, quarterOf } from "@/lib/members";
import { formatMoney } from "@/lib/money";
import { priceLabel, taxFor } from "@/lib/tax";
import { Brand, BusinessHeader } from "@/components/business-header";
import { PoweredBy } from "@/components/powered-by";
import { BookingThemeFooter } from "@/components/booking-footer";
import { freeUsed, memberByToken } from "@/server/members";
import { clientMetadata, missingPage } from "@/server/client-metadata";
import { getActiveServices, getBusinessBySlug } from "@/server/public";

// A personal link: keep it out of search results and other sites' referrers.
const PRIVATE = { robots: { index: false, follow: false }, referrer: "no-referrer" } as const;

export async function generateMetadata({ params }: PageProps<"/[slug]/m/[token]">): Promise<Metadata> {
  const { slug, token } = await params;
  const business = await getBusinessBySlug(slug);
  // A link that isn't a member's says nothing about whether the page exists.
  if (!business || !(await memberByToken(business, token))) return { ...(await missingPage(slug)), ...PRIVATE };
  return clientMetadata(business, { title: "Member booking", ...PRIVATE });
}

/** A member's own page: every service they can book, members-only ones included, with their perks. */
async function MemberHome({ params }: { params: PageProps<"/[slug]/m/[token]">["params"] }) {
  const { slug, token } = await params;
  const business = await getBusinessBySlug(slug);
  const member = business ? await memberByToken(business, token) : null;
  if (!business || !member) notFound();
  const now = new Date();
  const quarter = quarterOf(now, business.timezone);
  const services = await Promise.all(
    (await getActiveServices(business, true)).map(async (s) => {
      const used = s.memberFreePerQuarter ? await freeUsed(db, member, s, now, business.timezone) : 0;
      return { s, quote: memberPrice(s, used), freeLeft: Math.max(0, (s.memberFreePerQuarter ?? 0) - used) };
    }),
  );
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <Brand business={business}>
        <div className="mb-5"><BusinessHeader business={business} compact /></div>
        <div className="card flex items-center gap-3 p-4" data-testid="member-home">
          <span className="rounded-xl bg-tint p-2.5 text-brand"><BadgeCheck size={22} aria-hidden /></span>
          <div>
            <h1 className="text-lg font-bold">Welcome, {member.name.split(/\s+/)[0]}</h1>
            <p className="text-sm text-muted">Your member link. Member prices apply when you book from here.</p>
          </div>
        </div>
        {services.length === 0 ? (
          <p className="card mt-4 p-5 text-muted">Nothing is open for booking right now.</p>
        ) : (
          <ul className="mt-4 space-y-3" data-testid="member-home-services">
            {services.map(({ s, quote, freeLeft }) => (
              <li key={s.id}>
                <Link href={`/${business.slug}/${s.slug}?m=${member.linkToken}`} className="card flex items-center gap-3 p-4 transition-colors hover:border-brand">
                  <span className="h-12 w-1.5 shrink-0 rounded-full" style={{ background: s.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">
                      {s.name}
                      {s.membersOnly ? <span className="ml-2 rounded-full bg-tint px-2 py-0.5 text-xs font-bold text-brand">Members only</span> : null}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-muted">
                      <span className="inline-flex items-center gap-1"><Clock size={14} /> {s.durationMinutes} min</span>
                      <span className="font-semibold text-ink" data-testid="member-home-price">
                        {quote.perk === "free"
                          ? `Free · ${freeLeft} left in ${quarter.label}`
                          : quote.perk === "discount"
                            ? `${priceLabel(quote.totalMinor, business.currency, taxFor(business, s))} member price`
                            : priceLabel(s.priceMinor, business.currency, taxFor(business, s))}
                      </span>
                      {quote.perk && s.priceMinor > 0 ? <s>{formatMoney(s.priceMinor, business.currency)}</s> : null}
                    </span>
                  </span>
                  <ChevronRight className="shrink-0 text-muted" size={20} />
                </Link>
              </li>
            ))}
          </ul>
        )}
        <PoweredBy show={!hasPro(business)} />
      </Brand>
      <BookingThemeFooter />
    </main>
  );
}

export default function Page({ params }: PageProps<"/[slug]/m/[token]">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-lg px-4 py-8"><div className="h-64 animate-pulse rounded-[12px] bg-surface/60" /></main>}>
      <MemberHome params={params} />
    </Suspense>
  );
}
