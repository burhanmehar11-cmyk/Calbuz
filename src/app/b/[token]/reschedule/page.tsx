import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { Brand, BusinessHeader } from "@/components/business-header";
import { BookingThemeFooter } from "@/components/booking-footer";
import { computeAvailability, toPublicDays } from "@/lib/availability";
import { blockedMessage, clientChange, policyForClients, policyOf } from "@/lib/booking-policy";
import { allTimeZones } from "@/lib/countries";
import { examplePhone } from "@/lib/phone";
import { dateKeyInZone, formatDate, formatTime } from "@/lib/time";
import { isCollective, loadAvailabilityInput, staffForService } from "@/server/availability";
import { hostLabel } from "@/lib/hosts";
import { getBookingByToken } from "@/server/bookings";
import { clientMetadata } from "@/server/client-metadata";
import { BookingFlow } from "@/app/[slug]/[service]/booking-flow";

export async function generateMetadata({ params }: PageProps<"/b/[token]/reschedule">): Promise<Metadata> {
  const data = await getBookingByToken((await params).token);
  const page = { title: "Change your time", robots: { index: false } };
  return data ? clientMetadata(data.business, page) : page;
}

async function Reschedule({ params }: { params: PageProps<"/b/[token]/reschedule">["params"] }) {
  const { token } = await params;
  await io();
  const data = await getBookingByToken(token);
  if (!data) notFound();
  const { booking, business, service, staff } = data;
  const now = new Date();
  const rules = policyOf(business);
  const check = clientChange("reschedule", rules, booking, now);
  const tz = booking.inviteeTimezone ?? business.timezone;

  const header = (
    <div className="mb-5 flex items-center justify-between gap-3">
      <BusinessHeader business={business} compact />
      <Link href={`/b/${token}`} className="btn-ghost btn-sm shrink-0">
        <ArrowLeft size={16} /> Your booking
      </Link>
    </div>
  );

  if (!check.ok) {
    return (
      <Brand business={business}>
        {header}
        <section className="card p-5" data-testid="reschedule-blocked">
          <h1 className="text-xl font-bold">This booking can’t be moved online</h1>
          <p className="mt-2 text-muted">{blockedMessage("reschedule", check, rules, business.name)}</p>
        </section>
      </Brand>
    );
  }

  const people = await staffForService(db, business, service.id);
  const together = isCollective(business, service) && people.length > 1;
  // Start with the same person if they still take this service.
  const sameStaff = booking.staffId && people.some((p) => p.id === booking.staffId) ? booking.staffId : null;
  const input = await loadAvailabilityInput(db, business, service, dateKeyInZone(now, business.timezone), 14, now, sameStaff, {
    exclude: { id: booking.id, start: booking.startAt, end: booking.endAt },
    durationMinutes: Math.round((booking.endAt.getTime() - booking.startAt.getTime()) / 60_000),
  });

  return (
    <Brand business={business}>
      {header}
      <h1 className="text-2xl font-bold tracking-[-0.01em]">Change your time</h1>
      <p className="mt-1 text-[15px] text-muted" data-testid="current-time">
        {service.name}
        {staff ? ` with ${hostLabel(data.hosts.map((h) => h.name))}` : ""}, now {formatDate(booking.startAt, tz)} at {formatTime(booking.startAt, tz)}
      </p>
      <div className="mt-6">
        <BookingFlow
          businessSlug={business.slug}
          linkToken={null}
          timezone={business.timezone}
          zones={allTimeZones()}
          currency={business.currency}
          contactMode={business.contactMode}
          phonePlaceholder={examplePhone(business.country)}
          allowPayAtVisit={business.allowPayAtVisit}
          service={{
            slug: service.slug,
            name: service.name,
            durationMinutes: service.durationMinutes,
            priceMinor: service.priceMinor,
            depositMinor: service.depositMinor,
            kind: service.kind,
            requiresApproval: service.requiresApproval,
            questions: [],
          }}
          staff={together ? [] : people.map((p) => ({ id: p.id, name: p.name }))}
          initialDays={toPublicDays(computeAvailability(input))}
          policy={policyForClients(business)}
          reschedule={{ token, currentStart: booking.startAt.toISOString(), staffId: together ? null : sameStaff }}
          recurring={false}
          discount={false}
          reminder={false}
        />
      </div>
    </Brand>
  );
}

export default function Page({ params }: PageProps<"/b/[token]/reschedule">) {
  return (
    <main className="mx-auto max-w-lg px-4 py-6">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[12px] bg-surface/60" />}>
        <Reschedule params={params} />
      </Suspense>
      <BookingThemeFooter />
    </main>
  );
}
