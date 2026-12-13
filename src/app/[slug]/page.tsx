import { hasPro } from "@/lib/access";
import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Clock, MapPin } from "lucide-react";
import { Brand, BusinessHeader } from "@/components/business-header";
import { PoweredBy } from "@/components/powered-by";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { formatMoney } from "@/lib/money";
import { DEFAULT_TEMPLATES, renderTemplate, waLink } from "@/lib/whatsapp";
import { getActiveServices, getBusinessBySlug } from "@/server/public";
import { BookingThemeFooter } from "@/components/booking-footer";

export async function generateMetadata({ params }: PageProps<"/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const business = await getBusinessBySlug(slug);
  if (!business) return { title: "Not found" };
  const title = `Book a time with ${business.name}`;
  return {
    title,
    description: business.description ?? `Pick a service and time. Book ${business.name} in seconds.`,
    openGraph: { title, description: business.description ?? "Book a time", siteName: "CalBuz" },
  };
}

function durationLabel(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

async function BusinessPage({ params }: { params: PageProps<"/[slug]">["params"] }) {
  const { slug } = await params;
  const business = await getBusinessBySlug(slug);
  if (!business) notFound();
  const services = await getActiveServices(business);

  const askLink = business.whatsappNumber
    ? waLink(
        renderTemplate(DEFAULT_TEMPLATES[business.defaultLanguage].client_question, { service: "a booking" }),
        business.whatsappNumber,
      )
    : null;

  return (
    <Brand business={business}>
      <BusinessHeader business={business} />
      {business.description ? <p className="mt-4 text-[15px] text-muted">{business.description}</p> : null}

      <h1 className="mt-8 mb-3 text-lg font-bold">Pick a service</h1>
      {services.length === 0 ? (
        <p className="card p-5 text-muted">No services are open for booking yet. Please check back soon.</p>
      ) : (
        <ul className="space-y-3">
          {services.map((s) => (
            <li key={s.id}>
              <Link
                href={`/${business.slug}/${s.slug}`}
                className="card flex items-center gap-3 p-4 transition-colors hover:border-brand"
              >
                <span className="h-12 w-1.5 shrink-0 rounded-full" style={{ background: s.color }} />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{s.name}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                    <span className="inline-flex items-center gap-1">
                      <Clock size={14} /> {durationLabel(s.durationMinutes)}{s.kind === "package" ? ` × ${s.sessionsCount} sessions` : ""}
                    </span>
                    <span className="font-semibold text-ink">
                      {s.priceMinor > 0 ? formatMoney(s.priceMinor, business.currency) : "Free"}
                    </span>
                    {s.depositMinor > 0 ? (
                      <span className="badge bg-accent/15 text-ink">
                        Deposit {formatMoney(s.depositMinor, business.currency)}
                      </span>
                    ) : null}
                    {s.kind === "group" ? <span className="badge bg-tint text-brand">Group · {s.capacity} seats</span> : null}
                  </span>
                </span>
                <ChevronRight className="shrink-0 text-muted" size={20} />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-8 space-y-3">
        {askLink ? (
          <a href={askLink} target="_blank" rel="noopener noreferrer" className="btn-whatsapp w-full">
            <WhatsAppIcon /> Chat on WhatsApp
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
      <PoweredBy show={!hasPro(business)} />
    </Brand>
  );
}

export default function Page({ params }: PageProps<"/[slug]">) {
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-[12px] bg-surface/60" />}>
        <BusinessPage params={params} />
      </Suspense>
      <BookingThemeFooter />
    </main>
  );
}
