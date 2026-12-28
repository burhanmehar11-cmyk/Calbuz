import { and, eq, inArray } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, ChevronRight, Clock } from "lucide-react";
import { db } from "@/db";
import { serviceStaff, staff } from "@/db/schema";
import { hasPro, hasTeam } from "@/lib/access";
import { formatMoney } from "@/lib/money";
import { Brand, BusinessAvatar, BusinessHeader } from "@/components/business-header";
import { PoweredBy } from "@/components/powered-by";
import { BookingThemeFooter } from "@/components/booking-footer";
import { clientMetadata, missingPage } from "@/server/client-metadata";
import { getActiveServices, getBusinessBySlug } from "@/server/public";

async function findMember(slug: string, member: string) {
  const business = await getBusinessBySlug(slug);
  if (!business || !hasTeam(business)) return null;
  const person = await db.query.staff.findFirst({
    where: and(eq(staff.businessId, business.id), eq(staff.slug, member.toLowerCase()), eq(staff.active, true)),
  });
  return person ? { business, person } : null;
}

export async function generateMetadata({ params }: PageProps<"/[slug]/with/[member]">): Promise<Metadata> {
  const { slug, member } = await params;
  const found = await findMember(slug, member);
  if (!found) return missingPage(slug);
  const { business, person } = found;
  return clientMetadata(business, {
    title: `Book ${person.name} at ${business.name}`,
    description: `Pick a service and a time with ${person.name}.`,
    path: `/${business.slug}/with/${person.slug}`,
  });
}

/** A team member's own booking link: the services they take, booked with them. */
async function MemberPage({ params }: { params: PageProps<"/[slug]/with/[member]">["params"] }) {
  const { slug, member } = await params;
  const found = await findMember(slug, member);
  if (!found) notFound();
  const { business, person } = found;
  const all = (await getActiveServices(business)).filter((s) => !s.collective);
  const links = all.length
    ? await db.select().from(serviceStaff).where(inArray(serviceStaff.serviceId, all.map((s) => s.id)))
    : [];
  // A service with no one assigned is open to everyone on the team.
  const services = all.filter((s) => {
    const own = links.filter((l) => l.serviceId === s.id);
    return own.length === 0 || own.some((l) => l.staffId === person.id);
  });
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <Brand business={business} tags>
        <div className="mb-5 flex items-center justify-between gap-3">
          <BusinessHeader business={business} compact />
          <Link href={`/${business.slug}`} className="btn-ghost btn-sm shrink-0">
            <ArrowLeft size={16} /> All services
          </Link>
        </div>
        <div className="card flex items-center gap-3 p-4" data-testid="member-header">
          <BusinessAvatar name={person.name} size={48} />
          <div>
            <h1 className="text-lg font-bold">Book with {person.name}</h1>
            <p className="text-sm text-muted">Pick a service. Your time is booked with {person.name}.</p>
          </div>
        </div>
        {services.length === 0 ? (
          <p className="card mt-4 p-5 text-muted">{person.name} has no services open for booking right now.</p>
        ) : (
          <ul className="mt-4 space-y-3" data-testid="member-services">
            {services.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/${business.slug}/${s.slug}?staff=${person.id}`}
                  className="card flex items-center gap-3 p-4 transition-colors hover:border-brand"
                >
                  <span className="h-12 w-1.5 shrink-0 rounded-full" style={{ background: s.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{s.name}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-muted">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={14} /> {s.durationMinutes} min
                      </span>
                      <span className="font-semibold text-ink">{s.priceMinor > 0 ? formatMoney(s.priceMinor, business.currency) : "Free"}</span>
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

export default function Page({ params }: PageProps<"/[slug]/with/[member]">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-lg px-4 py-8"><div className="h-64 animate-pulse rounded-[12px] bg-surface/60" /></main>}>
      <MemberPage params={params} />
    </Suspense>
  );
}
