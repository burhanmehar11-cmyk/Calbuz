import { displayPlan } from "@/lib/access";
import { hasTeam } from "@/lib/access";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { aiReady } from "@/server/ai/client";
import { requireBusiness } from "@/server/auth";
import { ownRooms } from "@/server/rooms";
import { ServiceForm } from "../service-form";
import { activeStaff, serviceFormValues } from "../load";

export const metadata: Metadata = { title: "New service" };

async function NewService({ searchParams }: { searchParams: PageProps<"/app/services/new">["searchParams"] }) {
  const { business } = await requireBusiness();
  const { welcome } = await searchParams;
  const [initial, people, rooms] = await Promise.all([
    serviceFormValues(business.id, business.currency), hasTeam(business) ? activeStaff(business.id) : [], hasTeam(business) ? ownRooms(business.id) : [],
  ]);
  return (
    <>
      {welcome ? (
        <div className="mb-5 rounded-[12px] bg-tint p-4">
          <p className="font-bold">Your page is live at calbuz.com/{business.slug}</p>
          <p className="mt-1 text-[15px] text-muted">
            Add your first service so clients can book it. Your hours are set to Mon–Sat, 10 AM – 8 PM, and your
            country&rsquo;s public holidays are added. Change them any time in Settings.
          </p>
        </div>
      ) : null}
      <ServiceForm plan={displayPlan(business)} initial={initial!} staff={people.map((p) => ({ id: p.id, name: p.name }))} rooms={rooms} currency={business.currency} tax={business.tax} clinicQueue={business.clinicQueueEnabled} ai={aiReady()} />
    </>
  );
}

export default function NewServicePage(props: PageProps<"/app/services/new">) {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="New service" />
      <Suspense fallback={<PageSkeleton />}>
        <NewService searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
