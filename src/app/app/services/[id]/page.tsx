import { displayPlan } from "@/lib/access";
import { hasTeam, canOffer } from "@/lib/access";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PlanLock } from "@/components/plan-lock";
import { notFound } from "next/navigation";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { aiReady } from "@/server/ai/client";
import { requireBusiness } from "@/server/auth";
import { ownRooms } from "@/server/rooms";
import { ServiceForm } from "../service-form";
import { activeStaff, serviceFormValues } from "../load";

export const metadata: Metadata = { title: "Edit service" };

async function EditService({ params }: { params: PageProps<"/app/services/[id]">["params"] }) {
  const { business } = await requireBusiness();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [initial, people, rooms] = await Promise.all([
    serviceFormValues(business.id, business.currency, id), hasTeam(business) ? activeStaff(business.id) : [], hasTeam(business) ? ownRooms(business.id) : [],
  ]);
  if (!initial) notFound();
  if (!canOffer(business, { ...initial, depositMinor: initial.deposit ? 1 : 0 })) return <PlanLock feature={initial.name} />;
  return <ServiceForm plan={displayPlan(business)} initial={initial} staff={people.map((p) => ({ id: p.id, name: p.name }))} rooms={rooms} currency={business.currency} tax={business.tax} clinicQueue={business.clinicQueueEnabled} ai={aiReady()} />;
}

export default function EditServicePage(props: PageProps<"/app/services/[id]">) {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Edit service" />
      <Suspense fallback={<PageSkeleton />}>
        <EditService params={props.params} />
      </Suspense>
    </div>
  );
}
