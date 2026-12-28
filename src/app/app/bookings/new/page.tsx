import { hasTeam } from "@/lib/access";
import { PlanLock } from "@/components/plan-lock";
import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { services, staff } from "@/db/schema";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { taxFor } from "@/lib/tax";
import { dateKeyInZone, isDateKey, minutesInZone, minutesToInputValue } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { waitlistRequest } from "@/server/waitlist";
import { wishLabel } from "@/lib/waitlist";
import { extrasOf, pickExtras } from "@/lib/extras";
import { examplePhone } from "@/lib/phone";
import { WalkInForm } from "./walk-in-form";

export const metadata: Metadata = { title: "Add booking" };

async function NewBooking({ searchParams }: { searchParams: PageProps<"/app/bookings/new">["searchParams"] }) {
  const { business } = await requireBusiness();
  if (!hasTeam(business)) return <PlanLock feature="Walk-in and phone bookings" team />;
  const sp = await searchParams;
  const now = new Date();
  const waiting = typeof sp.waiting === "string" ? await waitlistRequest(business.id, sp.waiting) : null;
  const theirDay = waiting?.startAt ? dateKeyInZone(waiting.startAt, business.timezone) : waiting?.fromDate;
  const [svc, people] = await Promise.all([
    db.query.services.findMany({
      where: and(eq(services.businessId, business.id), eq(services.active, true)),
      orderBy: [asc(services.sortOrder)],
    }),
    db.query.staff.findMany({
      where: and(eq(staff.businessId, business.id), eq(staff.active, true)),
      orderBy: [asc(staff.sortOrder)],
    }),
  ]);
  if (svc.length === 0) {
    return (
      <div className="card p-6 text-center">
        <p className="font-semibold">Add a service first.</p>
        <Link href="/app/services/new" className="btn-primary mt-4">Add a service</Link>
      </div>
    );
  }
  const theirs = svc.find((s) => s.id === waiting?.serviceId);
  const theirExtras = Object.fromEntries(((theirs ? pickExtras(extrasOf(theirs, business), waiting?.extras) : null) ?? []).map((x) => [x.id, x.quantity]));
  // Default to the next quarter hour.
  const nowMin = minutesInZone(now, business.timezone);
  const rounded = Math.min(Math.ceil(nowMin / 15) * 15, 23 * 60 + 45);
  return (
    <WalkInForm
      services={svc.map((s) => ({ id: s.id, name: s.kind === "package" ? `${s.name} · ${s.sessionsCount} sessions` : s.name, durationMinutes: s.durationMinutes, priceMinor: s.priceMinor, tax: taxFor(business, s), extras: extrasOf(s, business) }))}
      currency={business.currency}
      staff={people.map((p) => ({ id: p.id, name: p.name }))}
      waiting={waiting ? { id: waiting.id, name: waiting.name, phone: waiting.phone ?? "", email: waiting.email, serviceId: waiting.serviceId, staffId: waiting.staffId ?? "", extras: theirExtras, wish: `${wishLabel(waiting)}${waiting.timezone === business.timezone ? "" : ` (${waiting.timezone.replace(/_/g, " ")} time)`}` } : null}
      defaultDate={typeof sp.date === "string" && isDateKey(sp.date) ? sp.date : theirDay && theirDay > dateKeyInZone(now, business.timezone) ? theirDay : dateKeyInZone(now, business.timezone)}
      defaultTime={minutesToInputValue(waiting?.startAt ? minutesInZone(waiting.startAt, business.timezone) : rounded)}
      phonePlaceholder={examplePhone(business.country)}
      whatsappUpdates={business.clinicQueueEnabled}
    />
  );
}

export default function NewBookingPage(props: PageProps<"/app/bookings/new">) {
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Add booking" subtitle="For walk-ins and phone bookings." />
      <Suspense fallback={<PageSkeleton />}>
        <NewBooking searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
