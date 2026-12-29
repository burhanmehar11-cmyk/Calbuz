import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Brand, BusinessHeader } from "@/components/business-header";
import { BookingThemeFooter } from "@/components/booking-footer";
import { PoweredBy } from "@/components/powered-by";
import { hasPro } from "@/lib/access";
import { clientMetadata, missingPage } from "@/server/client-metadata";
import { pageLanguage } from "@/server/page-language";
import { getBusinessBySlug } from "@/server/public";
import { publicRoutingForm } from "@/server/routing";
import { RoutingFormView } from "./routing-form";

type Params = PageProps<"/[slug]/r/[form]">["params"];

async function load(params: Params) {
  const { slug, form: formSlug } = await params;
  const business = await getBusinessBySlug(slug);
  // Routing forms are a Pro feature: a downgraded business's forms stop answering.
  const form = business && hasPro(business) ? await publicRoutingForm(business.id, formSlug) : null;
  return business && form ? { business, form } : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const found = await load(params);
  if (!found) return missingPage((await params).slug);
  return clientMetadata(found.business, { title: `${found.form.title} · ${found.business.name}`, robots: { index: false } });
}

async function RoutingPage({ params }: { params: Params }) {
  const found = await load(params);
  if (!found) notFound();
  const { business, form } = found;
  const t = await pageLanguage(business);
  return (
    <Brand business={business} t={t} tags>
      <BusinessHeader business={business} compact />
      <h1 className="mt-6 text-2xl font-bold tracking-[-0.01em] skin-title">{form.title}</h1>
      {form.intro ? <p className="mt-2 whitespace-pre-line text-[15px] text-muted" dir="auto">{form.intro}</p> : null}
      <div className="mt-6">
        <RoutingFormView businessSlug={business.slug} formSlug={form.slug} questions={form.questions} />
      </div>
      <PoweredBy show={!hasPro(business)} />
    </Brand>
  );
}

export default function Page({ params }: PageProps<"/[slug]/r/[form]">) {
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <Suspense fallback={<div className="h-80 animate-pulse rounded-[12px] bg-surface/60" />}>
        <RoutingPage params={params} />
      </Suspense>
      <BookingThemeFooter />
    </main>
  );
}
