import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarPlus, CheckCircle2, Hourglass, MapPin, Video, XCircle } from "lucide-react";
import { BusinessHeader } from "@/components/business-header";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { formatMoney } from "@/lib/money";
import { formatDate, formatTime, formatLongDate, zoneLabel } from "@/lib/time";
import { getBookingByToken, hasEnded } from "@/server/bookings";
import { bookingVars, loadTemplates, messageLink } from "@/server/messages";
import { CancelButton } from "./cancel-button";
import { LiveQueue } from "./live-queue";
import { WhatsappUpdates } from "./whatsapp-updates";
import { patientQueueState } from "@/server/queue";
import { isOptedOut } from "@/server/message-jobs";
import { BookingThemeFooter } from "@/components/booking-footer";

export const metadata: Metadata = { title: "Your booking", robots: { index: false } };

async function Manage({ params, searchParams }: PageProps<"/b/[token]">) {
  const { token } = await params;
  const { new: isNew } = await searchParams;
  const data = await getBookingByToken(token);
  if (!data) notFound();
  const { booking, business, service, client, staff } = data;
  // Show times where the client is; the business's zone is noted when it differs.
  const tz = booking.inviteeTimezone ?? business.timezone;
  const otherZone = tz !== business.timezone;
  const cancelled = booking.status === "cancelled";
  const pending = booking.status === "pending_approval";
  const past = hasEnded(booking);

  const saved = await loadTemplates(business.id);
  const vars = bookingVars(business, service, booking, client);
  const lang = business.defaultLanguage;
  const messageBusiness = business.whatsappNumber
    ? messageLink("client_booked", vars, business.whatsappNumber, saved, lang)
    : null;
  const rescheduleLink = business.whatsappNumber
    ? messageLink("client_reschedule", vars, business.whatsappNumber, saved, lang)
    : null;
  const outstanding = booking.amountDueMinor - booking.amountPaidMinor;

  // Clinic queue: the live line and the patient's WhatsApp switch.
  const inQueue = business.clinicQueueEnabled && service.kind === "one_on_one";
  const queue = inQueue ? await patientQueueState(booking, business) : null;
  const whatsappOn = inQueue && !!client.phone && booking.whatsappOptIn && !(await isOptedOut(client.phone, business.id));
  const showWhatsapp = inQueue && !!client.phone && !cancelled && !past;

  return (
    <>
      <BusinessHeader business={business} compact />
      <div className="mt-6 text-center">
        {cancelled ? (
          <XCircle className="mx-auto text-alert" size={48} />
        ) : pending ? (
          <Hourglass className="mx-auto text-accent" size={48} />
        ) : (
          <CheckCircle2 className="mx-auto text-success" size={48} />
        )}
        <h1 className="mt-3 text-2xl font-bold">
          {cancelled
            ? "This booking is cancelled"
            : pending
              ? "Request sent!"
              : isNew
                ? `You’re booked for ${formatLongDate(booking.startAt, tz)} at ${formatTime(booking.startAt, tz)} (${zoneLabel(booking.startAt, tz)}).`
                : "Your booking"}
        </h1>
        {pending ? (
          <p className="mt-2 text-muted">
            {business.name} will confirm your time
            {business.contactMode === "email" ? " by email" : business.contactMode === "whatsapp" ? ", usually on WhatsApp" : ""}.
          </p>
        ) : null}
      </div>

      {queue ? (
        <LiveQueue
          token={booking.manageToken}
          initial={queue}
          dateLabel={booking.queueDate ? formatDate(booking.startAt, business.timezone) : null}
        />
      ) : null}

      <div className="card mt-6 p-5">
        <dl className="space-y-3 text-[15px]">
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Service</dt>
            <dd className="text-right font-semibold">{service.name}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">When</dt>
            <dd className="text-right font-semibold">
              {formatDate(booking.startAt, tz)}, {formatTime(booking.startAt, tz)}
              <span className="block text-xs font-normal text-muted">
                <span className="font-mono">{zoneLabel(booking.startAt, tz)}</span>
                {otherZone ? ` · ${formatTime(booking.startAt, business.timezone)} for ${business.name}` : ""}
              </span>
            </dd>
          </div>
          {staff ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted">With</dt>
              <dd className="text-right font-semibold">{staff.name}</dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Booking</dt>
            <dd className="text-right font-semibold">#{booking.code}</dd>
          </div>
          {booking.paymentStatus !== "none" ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Payment</dt>
              <dd className="text-right font-semibold">
                {booking.paymentStatus === "paid"
                  ? "Paid"
                  : booking.paymentStatus === "pay_at_visit"
                    ? `${formatMoney(outstanding, business.currency)} at your visit`
                    : booking.paymentStatus === "deposit_paid"
                      ? "Deposit paid"
                      : `${formatMoney(outstanding, business.currency)} deposit due`}
              </dd>
            </div>
          ) : null}
        </dl>
        {booking.paymentStatus === "due" && !cancelled ? (
          <p className="mt-4 rounded-[10px] bg-accent/15 p-3 text-sm">
            {business.paymentInstructions
              ? `To hold this time, pay the deposit: ${business.paymentInstructions}`
              : `${business.name} will send you payment details to hold this time.`}
          </p>
        ) : null}
      </div>

      {showWhatsapp ? <WhatsappUpdates token={booking.manageToken} on={whatsappOn} /> : null}

      {!cancelled ? (
        <div className="mt-6 space-y-3">
          {booking.meetingUrl && !past ? (
            <a href={booking.meetingUrl} target="_blank" rel="noopener noreferrer" className="btn-primary w-full" data-testid="join-meeting">
              <Video size={18} /> Join on {booking.meetingProvider === "zoom" ? "Zoom" : "Google Meet"}
            </a>
          ) : null}
          {messageBusiness ? (
            <a href={messageBusiness} target="_blank" rel="noopener noreferrer" className="btn-whatsapp w-full">
              <WhatsAppIcon /> Message {business.name} on WhatsApp
            </a>
          ) : null}
          {!past ? (
            <a href={`/b/${booking.manageToken}/invite.ics`} className="btn-secondary w-full">
              <CalendarPlus size={18} /> Add to calendar
            </a>
          ) : null}
          {business.address ? (
            <a
              href={business.mapsUrl ?? `https://maps.google.com/?q=${encodeURIComponent(business.address)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary w-full"
            >
              <MapPin size={18} /> Get directions
            </a>
          ) : null}
          {!past ? (
            <div className="pt-4">
              {rescheduleLink ? (
                <a href={rescheduleLink} target="_blank" rel="noopener noreferrer" className="btn-ghost btn-sm w-full">
                  Need a different time? Ask on WhatsApp
                </a>
              ) : null}
              <CancelButton token={booking.manageToken} />
            </div>
          ) : null}
        </div>
      ) : (
        <Link href={`/${business.slug}`} className="btn-primary mt-6 w-full">
          Book another time
        </Link>
      )}
    </>
  );
}

export default function Page(props: PageProps<"/b/[token]">) {
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[12px] bg-surface/60" />}>
        <Manage {...props} />
      </Suspense>
      <BookingThemeFooter />
    </main>
  );
}
