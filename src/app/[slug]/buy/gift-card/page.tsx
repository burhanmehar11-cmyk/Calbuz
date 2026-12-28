import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BookingThemeFooter } from "@/components/booking-footer";
import { Brand, BusinessHeader } from "@/components/business-header";
import { PoweredBy } from "@/components/powered-by";
import { hasPro } from "@/lib/access";
import { monthsLabel, otherAmounts } from "@/lib/gift-cards";
import { formatMoney } from "@/lib/money";
import { clientMetadata, missingPage } from "@/server/client-metadata";
import { getBusinessBySlug } from "@/server/public";
import { GiftOrderForm } from "./order-form";

type Params = PageProps<"/[slug]/buy/gift-card">["params"];

async function load(params: Params) {
  const business = await getBusinessBySlug((await params).slug);
  return business?.giftCards?.selling ? { business, offer: business.giftCards } : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const found = await load(params);
  if (!found) return missingPage((await params).slug);
  const { business } = found;
  return clientMetadata(business, {
    title: `Gift cards for ${business.name}`,
    description: `Give someone a gift card for ${business.name}. Choose an amount, add a few words, and they pick their own time.`,
    path: `/${business.slug}/buy/gift-card`,
  });
}

/** Where people buy a card from a business. Anyone may open it, so the business's own tags run here. */
async function BuyGiftCard({ params }: { params: Params }) {
  const found = await load(params);
  if (!found) notFound();
  const { business, offer } = found;
  const money = (minor: number) => ({ minor, label: formatMoney(minor, business.currency) });
  const { min, max } = otherAmounts(offer);
  return (
    <Brand business={business} tags>
      <div className="flex items-center justify-between gap-3">
        <BusinessHeader business={business} compact />
        <Link href={`/${business.slug}`} className="btn-ghost btn-sm shrink-0"><ArrowLeft size={16} aria-hidden /> Services</Link>
      </div>
      <h1 className="mt-6 text-2xl font-bold tracking-[-0.02em] skin-title">Give a gift card</h1>
      <p className="mt-2 text-[15px] text-muted">
        They choose what it’s for and when they come. The card has a code to use when they book online, or to show at a visit
        {offer.months ? `, and works for ${monthsLabel(offer.months)}` : ""}.
      </p>
      {offer.note ? <p className="mt-3 whitespace-pre-line text-[15px] text-muted wrap-anywhere">{offer.note}</p> : null}
      <GiftOrderForm
        slug={business.slug}
        business={business.name}
        amounts={offer.amounts.map(money)}
        other={offer.other && max > min ? { min: money(min).label, max: money(max).label } : null}
      />
      <PoweredBy show={!hasPro(business)} />
    </Brand>
  );
}

export default function Page({ params }: PageProps<"/[slug]/buy/gift-card">) {
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[12px] bg-surface/60" />}>
        <BuyGiftCard params={params} />
      </Suspense>
      <BookingThemeFooter />
    </main>
  );
}
