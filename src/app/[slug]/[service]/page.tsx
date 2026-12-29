import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { LANG_PARAM } from "@/lib/i18n/cookie";
import { mainLanguage, pageWords } from "@/server/page-language";
import { clientMetadata, missingPage } from "@/server/client-metadata";
import { getBusinessBySlug, resolveBookingTarget } from "@/server/public";
import { BookingPage } from "./booking-page";
import { BookingThemeFooter } from "@/components/booking-footer";

type Params = PageProps<"/[slug]/[service]">["params"];

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: PageProps<"/[slug]/[service]">["searchParams"] }): Promise<Metadata> {
  const { slug, service: serviceSlug } = await params;
  const { m } = await searchParams;
  const business = await getBusinessBySlug(slug);
  const target = business ? await resolveBookingTarget({ business: slug, service: serviceSlug, member: typeof m === "string" ? m : null }) : null;
  const service = target?.service;
  if (!business || !service) return missingPage(slug);
  return clientMetadata(business, {
    title: `${service.name} · ${business.name}`,
    description: pageWords(mainLanguage(business))("Book {service} with {name}.", { service: service.name, name: business.name }),
    path: `/${business.slug}/${service.slug}`,
  });
}

async function ServiceBooking({ params, searchParams }: PageProps<"/[slug]/[service]">) {
  const { slug, service: serviceSlug } = await params;
  const { start, staff, name, email, m, len, x, [LANG_PARAM]: lang } = await searchParams;
  const target = await resolveBookingTarget({ business: slug, service: serviceSlug, member: typeof m === "string" ? m : null });
  if (!target) notFound();
  const one = (v: string | string[] | undefined, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
  return (
    <BookingPage
      target={target}
      requestedStart={one(start, 40)}
      requestedStaff={one(staff, 40)}
      requestedLength={Number(one(len, 4)) || undefined}
      requestedExtras={one(x, 400)}
      asked={one(lang, 5)}
      prefill={{ name: one(name, 120), email: one(email, 200) }}
    />
  );
}

export default function Page({ params, searchParams }: PageProps<"/[slug]/[service]">) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[12px] bg-surface/60" />}>
        <ServiceBooking params={params} searchParams={searchParams} />
      </Suspense>
      <BookingThemeFooter />
    </main>
  );
}
