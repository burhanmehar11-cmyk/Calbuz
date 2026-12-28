import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { asc, eq } from "drizzle-orm";
import { BellRing, CalendarPlus, Mail, Phone } from "lucide-react";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import { SubmitButton } from "@/components/submit-button";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { db } from "@/db";
import { services } from "@/db/schema";
import { hasPro, hasTeam } from "@/lib/access";
import { formatPhone } from "@/lib/phone";
import { formatDate } from "@/lib/time";
import { wishLabel } from "@/lib/waitlist";
import { waLink } from "@/lib/whatsapp";
import { requireBusiness } from "@/server/auth";
import { waitlistFor, wishedExtras } from "@/server/waitlist";
import { removeFromWaitlist, setWaitlist } from "./actions";

export const metadata: Metadata = { title: "Waiting list" };

async function Waitlist() {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return <PlanLock feature="A waiting list for when you’re fully booked" />;
  const [{ rows, booked }, own] = await Promise.all([
    waitlistFor(business.id),
    db.select({ id: services.id, name: services.name, color: services.color, on: services.waitlist }).from(services).where(eq(services.businessId, business.id)).orderBy(asc(services.sortOrder), asc(services.name)),
  ]);
  const on = own.filter((s) => s.on);
  const team = hasTeam(business);

  return (
    <div className="space-y-6">
      {on.length === 0 ? (
        <section className="card p-6" data-testid="waitlist-off">
          <h2 className="flex items-center gap-2 text-lg font-bold"><BellRing size={20} className="text-brand" aria-hidden /> Fill the gaps that cancellations leave</h2>
          <p className="mt-2 max-w-2xl text-[15px] text-muted">
            When nothing suits a client, or a class is full, they can join your waiting list. The moment a time opens, everyone it suits gets an
            email with a link to book it, and it goes to whoever books first. You don’t have to call anyone.
          </p>
          {own.length ? (
            <form action={setWaitlist.bind(null, null, true)} className="mt-4">
              <SubmitButton className="btn-primary" pendingText="Turning on…">Turn on for all my services</SubmitButton>
            </form>
          ) : (
            <Link href="/app/services/new" className="btn-primary mt-4">Add a service first</Link>
          )}
        </section>
      ) : null}

      {on.length || rows.length ? (
        <section className="card p-0">
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
            <h2 className="font-bold">Waiting now</h2>
            <span className="text-sm text-muted">{rows.length === 1 ? "1 person" : `${rows.length} people`}</span>
            {booked ? <span className="badge ml-auto bg-success/10 text-success" data-testid="waitlist-booked">{booked} booked from the list in 90 days</span> : null}
          </div>
          {rows.length === 0 ? (
            <p className="p-5 text-[15px] text-muted">Nobody is waiting. Clients see “Join the waiting list” under the times on your booking page.</p>
          ) : (
            <ul className="divide-y divide-line" data-testid="waitlist-rows">
              {rows.map(({ entry: e, service, person }) => (
                <li key={e.id} className="flex flex-wrap items-start gap-x-5 gap-y-3 p-5" data-testid="waitlist-row">
                  <div className="min-w-56 flex-1">
                    <p className="font-bold">{e.name}</p>
                    <p className="mt-0.5 flex items-center gap-2 text-[15px]">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: service.color }} aria-hidden />
                      {service.name}{person ? ` with ${person}` : ""}
                    </p>
                    {wishedExtras(e, service, business) ? <p className="mt-0.5 text-[15px]">+ {wishedExtras(e, service, business)}</p> : null}
                    <p className="mt-0.5 text-[15px] font-semibold">
                      {wishLabel(e)}
                      {e.timezone !== business.timezone ? <span className="font-normal text-muted"> ({e.timezone.replace(/_/g, " ")} time)</span> : null}
                    </p>
                    <p className="mt-1 text-sm text-muted">
                      Joined {formatDate(e.createdAt, business.timezone)}
                      {e.toldCount && e.toldAt ? ` · emailed ${e.toldCount === 1 ? "once" : `${e.toldCount} times`}, last on ${formatDate(e.toldAt, business.timezone)}` : " · nothing has opened yet"}
                      {!service.waitlist || !service.active ? " · not being checked: this service’s list is off" : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a href={`mailto:${e.email}`} className="btn-ghost btn-sm" title={e.email}><Mail size={15} aria-hidden /> Email</a>
                    {e.phone ? (
                      <>
                        <a href={waLink(`Hi ${e.name.split(" ")[0]}, this is ${business.name}. You’re on our waiting list for ${service.name}.`, e.phone)} target="_blank" rel="noreferrer" className="btn-ghost btn-sm"><WhatsAppIcon size={15} /> WhatsApp</a>
                        <a href={`tel:${e.phone}`} className="btn-ghost btn-sm" title={formatPhone(e.phone)}><Phone size={15} aria-hidden /> Call</a>
                      </>
                    ) : null}
                    {team ? <Link href={`/app/bookings/new?waiting=${e.id}`} className="btn-secondary btn-sm"><CalendarPlus size={15} aria-hidden /> Book them in</Link> : null}
                    <form action={removeFromWaitlist.bind(null, e.id)}>
                      <ConfirmButton className="btn-ghost btn-sm text-alert" message={`Remove ${e.name} from the waiting list? They won’t get an email about it.`}>Remove</ConfirmButton>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {on.length ? (
        <section className="card p-0" data-testid="waitlist-services">
          <div className="border-b border-line px-5 py-4">
            <h2 className="font-bold">Services with a waiting list</h2>
            <p className="mt-0.5 text-sm text-muted">Turning one off keeps the people on it, but they stop getting emails.</p>
          </div>
          <ul className="divide-y divide-line">
            {own.map((s) => (
              <li key={s.id} className="flex items-center gap-3 px-5 py-3">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden />
                <span className="min-w-0 flex-1 truncate font-semibold">{s.name}</span>
                <form action={setWaitlist.bind(null, s.id, !s.on)}>
                  <SubmitButton className={`btn-sm ${s.on ? "btn-ghost" : "btn-secondary"}`} pendingText="Saving…">{s.on ? "Turn off" : "Turn on"}</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export default function WaitlistPage() {
  return (
    <>
      <PageHeader title="Waiting list" subtitle="Clients who want a time you don’t have free yet." />
      <Suspense fallback={<PageSkeleton />}>
        <Waitlist />
      </Suspense>
    </>
  );
}
