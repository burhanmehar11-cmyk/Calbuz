import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowRight, BellRing, CalendarCheck, CalendarClock, Clock, Users } from "lucide-react";
import { BookingThemeFooter } from "@/components/booking-footer";
import { Brand, BusinessHeader } from "@/components/business-header";
import { SubmitButton } from "@/components/submit-button";
import { formatDate, formatTime } from "@/lib/time";
import { wishLabel } from "@/lib/waitlist";
import { clientMetadata } from "@/server/client-metadata";
import { bookingPageUrl } from "@/server/messages";
import { bookLink, openFor, waitlistByToken, wishedExtras } from "@/server/waitlist";
import { leaveWaitlist } from "./actions";

export async function generateMetadata({ params }: PageProps<"/w/[token]">): Promise<Metadata> {
  const data = await waitlistByToken((await params).token);
  const robots = { index: false };
  return data ? clientMetadata(data.business, { title: "Waiting list", description: `Your place on the waiting list of ${data.business.name}.`, robots }) : { title: "Waiting list", robots };
}

/** One client's request to hear when a time opens. A private link, so no tags run here and links out are plain <a>. */
async function WaitlistRequestPage({ params }: PageProps<"/w/[token]">) {
  const { token } = await params;
  await io();
  const now = new Date();
  const data = await waitlistByToken(token);
  if (!data) notFound();
  const { entry, business, service, person } = data;
  const zone = entry.timezone;
  const extras = wishedExtras(entry, service, business);
  const open = await openFor(data, now);
  const over = entry.status === "expired" || (entry.status === "waiting" && !!entry.startAt && entry.startAt <= now);
  const waiting = entry.status === "waiting" && !over;
  const time = (s: string) => ({ day: formatDate(new Date(s), zone), at: formatTime(new Date(s), zone) });
  return (
    <Brand business={business}>
      <BusinessHeader business={business} compact />
      <h1 className="mt-6 text-2xl font-bold tracking-[-0.02em] skin-title">
        {waiting ? "You’re on the waiting list" : entry.status === "booked" ? "You have a booking" : "You’re no longer on the list"}
      </h1>

      {waiting ? (
        <>
          <ul className="mt-4 space-y-2 text-[15px] font-semibold text-muted" data-testid="waitlist-request">
            <li className="flex items-start gap-3"><BellRing size={18} className="mt-0.5 shrink-0" aria-hidden /> <span>{service.name}{extras ? <span className="block font-normal">+ {extras}</span> : null}</span></li>
            {person ? <li className="flex items-start gap-3"><Users size={18} className="mt-0.5 shrink-0" aria-hidden /> With {person}</li> : null}
            <li className="flex items-start gap-3"><Clock size={18} className="mt-0.5 shrink-0" aria-hidden /> {wishLabel(entry)} ({zone.replace(/_/g, " ")} time)</li>
          </ul>
          {open.length ? (
            <section className="card mt-6 p-5" data-testid="waitlist-times">
              <h2 className="flex items-center gap-2 text-lg font-bold"><CalendarClock size={20} className="text-brand" aria-hidden /> Open now</h2>
              <p className="mt-1 text-sm text-muted">These go to whoever books first.</p>
              <ul className="mt-3 divide-y divide-line">
                {open.slice(0, 40).map((s) => (
                  <li key={s} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0 text-[15px]"><span className="font-semibold">{time(s).day}</span>, <span className="tabular-nums">{time(s).at}</span></span>
                    <a href={bookLink(data, s)} className="btn-primary btn-sm shrink-0" aria-label={`Book ${time(s).day}, ${time(s).at}`}>Book <ArrowRight size={15} aria-hidden /></a>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <p className="card mt-6 p-5 text-[15px]" data-testid="waitlist-none">
              Nothing is open {entry.startAt ? "in this class" : "on your days"} right now. We’ll email you as soon as that changes.
            </p>
          )}
          <form action={leaveWaitlist.bind(null, entry.token)} className="mt-6 border-t border-line pt-5">
            <p className="mb-3 text-sm text-muted">Don’t need it any more? Leave the list and we’ll delete your details from it.</p>
            <SubmitButton className="btn-secondary btn-sm" pendingText="Leaving…">Leave the waiting list</SubmitButton>
          </form>
        </>
      ) : (
        <div className="card mt-6 p-5" data-testid="waitlist-over">
          <p className="flex items-start gap-3 text-[15px]">
            <CalendarCheck size={20} className="mt-0.5 shrink-0 text-brand" aria-hidden />
            {entry.status === "booked"
              ? "You booked a time for this, so we’ve stopped looking. The details are in your confirmation email."
              : entry.status === "left"
                ? "You left the waiting list, and we won’t email you about it again."
                : over
                  ? "The days you asked for have passed."
                  : `${business.name} closed this request.`}
          </p>
          <a href={bookingPageUrl(business)} className="btn-secondary btn-sm mt-4">See all times</a>
        </div>
      )}
    </Brand>
  );
}

export default function WaitlistPage(props: PageProps<"/w/[token]">) {
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[12px] bg-surface/60" />}>
        <WaitlistRequestPage {...props} />
      </Suspense>
      <BookingThemeFooter />
    </main>
  );
}
