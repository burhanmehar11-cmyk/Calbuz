import { canInviteGuests } from "@/server/guest-access";
import { hasPro } from "@/lib/access";
import Link from "next/link";
import { io } from "next/cache";
import { ArrowLeft, Clock, Link2, Users } from "lucide-react";
import { db } from "@/db";
import { Brand, BusinessHeader } from "@/components/business-header";
import { PoweredBy } from "@/components/powered-by";
import { computeAvailability, toPublicDays } from "@/lib/availability";
import { allTimeZones } from "@/lib/countries";
import { formatMoney } from "@/lib/money";
import { examplePhone } from "@/lib/phone";
import { addDaysToKey, dateKeyInZone } from "@/lib/time";
import { loadAvailabilityInput, staffForService } from "@/server/availability";
import { hostLabel } from "@/lib/hosts";
import type { BookingTarget } from "@/server/public";
import { BookingFlow } from "./booking-flow";
import { policyForClients } from "@/lib/booking-policy";
import { durationChoices } from "@/lib/booking-options";

/** The service header and booking flow, shared by the public service page and single-use links. */
export async function BookingPage({ target, packageToken, requestedStart, requestedStaff, prefill }: {
  target: BookingTarget;
  packageToken?: string;
  requestedStart?: string;
  /** Preselect this person (from a routing form or a shared link), if they offer the service. */
  requestedStaff?: string;
  /** Fill the client's name and email from the link. */
  prefill?: { name?: string; email?: string };
}) {
  const { business, service, link } = target;
  await io();
  const now = new Date();
  // A shared time is a suggestion. Only preselect an exact, still-open UTC slot.
  const today = dateKeyInZone(now, business.timezone);
  const requested = requestedStart && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(requestedStart)
    ? new Date(requestedStart) : null;
  const date = requested && requested > now ? dateKeyInZone(requested, business.timezone) : today;
  const first = date <= addDaysToKey(today, service.bookingWindowDays ?? business.bookingWindowDays) ? date : today;
  const lengths = packageToken ? [service.durationMinutes] : durationChoices(service, business);
  const [people, guestsEnabled] = await Promise.all([
    staffForService(db, business, service.id),
    packageToken ? false : canInviteGuests(db, business.id, now),
  ]);
  const pickedStaff = requestedStaff && people.length > 1 && people.some((p) => p.id === requestedStaff) ? requestedStaff : null;
  const input = await loadAvailabilityInput(db, business, service, first, 14, now, pickedStaff);
  const initialDays = toPublicDays(computeAvailability(input));
  // Collective: the client meets everyone, so there's no one to pick.
  const together = !!input.collective;
  const initialStaffId = together ? null : pickedStaff;

  const selected = initialDays.find(day => day.slots.some(slot => slot.start === requestedStart));
  return (
    <Brand business={business}>
      <div className="mb-5 flex items-center justify-between gap-3">
        <BusinessHeader business={business} compact />
        {packageToken ? <Link className="btn-ghost btn-sm" href={`/b/${packageToken}`}>My package</Link> : link ? null : (
          <Link href={`/${business.slug}`} className="btn-ghost btn-sm shrink-0">
            <ArrowLeft size={16} /> Services
          </Link>
        )}
      </div>
      {link ? (
        <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-tint px-3 py-1 text-sm font-semibold text-brand">
          <Link2 size={14} /> Private link{link.label ? ` · ${link.label}` : ""}. Works for one booking.
        </p>
      ) : null}
      <h1 className="text-2xl font-bold tracking-[-0.01em]">{service.name}</h1>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 text-[15px] text-muted">
        <span className="inline-flex items-center gap-1">
          <Clock size={15} /> {lengths.length > 1 ? `${lengths[0]}–${lengths.at(-1)}` : service.durationMinutes} min
        </span>
        <span className="font-semibold text-ink">
          {packageToken ? "Included in your package" : service.priceMinor > 0 ? formatMoney(service.priceMinor, business.currency) : "Free"}
        </span>
      </p>
      {together ? (
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-tint px-3 py-1 text-sm font-semibold text-brand" data-testid="collective-hosts">
          <Users size={14} /> With {hostLabel(people.map((p) => p.name))}
        </p>
      ) : null}
      {service.kind === "package" && !packageToken && (
        <p className="mt-3 rounded-xl bg-tint p-4 text-sm">One price for {service.sessionsCount} sessions of {service.durationMinutes} minutes each. Choose your first session now. Once payment is confirmed, use your private booking link to schedule the rest.</p>
      )}
      {service.description && !packageToken ? <p className="mt-3 whitespace-pre-line text-[15px] text-muted">{service.description}</p> : null}
      <div className="mt-6">
        {requested && !selected && (
          <p role="status" className="mb-4 rounded-xl bg-tint p-3 text-sm">That time is no longer available. Please choose another opening.</p>
        )}
        <BookingFlow
          key={selected ? requestedStart : first}
          startsLater={first > today}
          guestsEnabled={guestsEnabled}
          initialStart={selected ? requestedStart : undefined}
          packageToken={packageToken}
          recurring={hasPro(business) && service.allowRecurring && !link && !packageToken}
          discount={hasPro(business) && !!service.couponCode && !packageToken}
          reminder={business.automaticReminders && !packageToken}
          businessSlug={business.slug}
          linkToken={link?.token ?? null}
          timezone={business.timezone}
          zones={allTimeZones()}
          currency={business.currency}
          contactMode={business.contactMode}
          phonePlaceholder={examplePhone(business.country)}
          allowPayAtVisit={business.allowPayAtVisit}
          whatsappUpdates={business.clinicQueueEnabled && service.kind === "one_on_one"}
          service={{
            slug: service.slug,
            name: service.name,
            durationMinutes: service.durationMinutes,
            priceMinor: service.priceMinor,
            depositMinor: service.depositMinor,
            kind: service.kind,
            requiresApproval: service.requiresApproval,
            questions: service.questions ?? [],
          }}
          durations={lengths}
          staff={together ? [] : people.map((p) => ({ id: p.id, name: p.name }))}
          initialStaffId={initialStaffId}
          prefill={prefill}
          initialDays={initialDays}
          policy={policyForClients(business)}
        />
      </div>
      <PoweredBy show={!hasPro(business)} />
    </Brand>
  );
}
