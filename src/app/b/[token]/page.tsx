import type { Metadata } from "next";
import { meetingLabel } from "@/lib/meetings";
import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { CalendarClock, CalendarPlus, CheckCircle2, CreditCard, Hourglass, MapPin, Video, XCircle } from "lucide-react";
import { Brand, BusinessHeader } from "@/components/business-header";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { bookingTotal, isDeposit as depositOf } from "@/lib/booking-price";
import { extraName, extrasPrice } from "@/lib/extras";
import { clientMayInvoice, clientMayRedo, invoiceable } from "@/lib/invoices";
import { taxOnTop, taxText } from "@/lib/tax";
import { rich } from "@/lib/i18n/rich";
import { zoneLabel } from "@/lib/time";
import { BookingPage } from "@/app/[slug]/[service]/booking-page";
import { resolveBookingTarget } from "@/server/public";
import { bookings } from "@/db/schema";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { getBookingById, packageBalance, getBookingByToken, hasEnded } from "@/server/bookings";
import { blockedMessage, clientChange, policyForClients, policyOf } from "@/lib/booking-policy";
import { payOptions } from "@/server/payments";
import { manualPayState } from "@/server/payments/manual";
import { PayMethods } from "@/components/pay-methods";
import { ClaimForm } from "./pay-direct";
import { bookingVars, loadTemplates, messageLink } from "@/server/messages";
import { CancelButton } from "./cancel-button";
import { InvoiceCard, type InvoiceWay } from "./invoice";
import { LiveQueue } from "./live-queue";
import { ReviewCard } from "./review";
import { WhatsappUpdates } from "./whatsapp-updates";
import { patientQueueState } from "@/server/queue";
import { isOptedOut } from "@/server/message-jobs";
import { BookingThemeFooter } from "@/components/booking-footer";
import { hasPro } from "@/lib/access";
import { redirectTarget } from "@/lib/after-booking";
import { canReview, publicName, reviewSettings } from "@/lib/reviews";
import { givesBack, returnedByCancelling } from "@/server/gift-money";
import { invoiceUrl, liveInvoice } from "@/server/invoices";
import { reviewOf } from "@/server/reviews";
import { AfterBookingRedirect } from "@/components/after-booking-redirect";
import { liveDomain } from "@/lib/white-label";
import { mainLanguage, pageLanguage, pageWords } from "@/server/page-language";
import { clientMetadata } from "@/server/client-metadata";

export async function generateMetadata({ params }: PageProps<"/b/[token]">): Promise<Metadata> {
  const data = await getBookingByToken((await params).token);
  const page = { title: data ? pageWords(mainLanguage(data.business))("Your booking") : "Your booking", robots: { index: false } };
  return data ? clientMetadata(data.business, page) : page;
}

async function Manage({ params, searchParams }: PageProps<"/b/[token]">) {
  const { token } = await params;
  const { new: isNew, pay, next, moved } = await searchParams;
  const data = await getBookingByToken(token);
  if (!data) notFound();
  const { booking, business, service, client, staff } = data;
  // A business with its own booking domain: older links and WhatsApp buttons, which open calbuz.com, go on to it.
  const domain = liveDomain(business);
  if (domain && (await headers()).get("host") !== domain) {
    const query = new URLSearchParams(Object.entries(await searchParams).filter((e): e is [string, string] => typeof e[1] === "string"));
    redirect(`https://${domain}/b/${token}${query.size ? `?${query}` : ""}`);
  }
  const t = await pageLanguage(business, { own: booking.language });
  const root = booking.packageSize ? booking : booking.packageRootId ? (await getBookingById(booking.packageRootId))?.booking : null;
  if (next === "1" && root) {
    const target = await resolveBookingTarget({ pack: root.manageToken });
    if (target) return <BookingPage target={target} packageToken={root.manageToken} own={root.language} />;
  }
  const series = booking.seriesId ? await db.query.bookings.findMany({
    where: and(eq(bookings.seriesId, booking.seriesId), eq(bookings.businessId, business.id), eq(bookings.clientId, booking.clientId)),
    columns: { manageToken: true, startAt: true, status: true }, orderBy: asc(bookings.startAt),
  }) : [];
  const pack = root ? await packageBalance(db, root) : null;
  // Show times where the client is; the business's zone is noted when it differs.
  const tz = booking.inviteeTimezone ?? business.timezone;
  const otherZone = tz !== business.timezone;
  const cancelled = booking.status === "cancelled";
  const pending = booking.status === "pending_approval";
  const past = hasEnded(booking);
  const review = past ? ((await reviewOf(booking.id)) ?? null) : null;
  const mayReview = canReview(business, booking, new Date());

  const saved = await loadTemplates(business);
  const vars = bookingVars(business, service, booking, client);
  const lang = business.defaultLanguage;
  const messageBusiness = business.whatsappNumber
    ? messageLink("client_booked", vars, business.whatsappNumber, saved, lang)
    : null;
  const rescheduleLink = business.whatsappNumber
    ? messageLink("client_reschedule", vars, business.whatsappNumber, saved, lang)
    : null;
  // What the client may change online, under the business's policy.
  const rules = policyOf(business);
  const canMove = clientChange("reschedule", rules, booking);
  const canCancel = clientChange("cancel", rules, booking);
  const policy = policyForClients(business, t);
  const outstanding = booking.amountDueMinor - booking.amountPaidMinor;
  const isDeposit = depositOf(booking, service);
  const extras = booking.extras ?? [];
  const total = bookingTotal(booking, service);
  const money = (minor: number) => t.money(minor, business.currency);
  const back = cancelled ? await returnedByCancelling(booking, business.timezone) : null;
  const invoice = await liveInvoice(booking.id);
  const invoiceWay: InvoiceWay | null =
    cancelled || !business.invoicing?.clients ? null
    : invoice ? (clientMayRedo(business.invoicing, invoice, new Date()) ? "redo" : null)
    : clientMayInvoice(business.invoicing, booking, total, new Date()) ? "now"
    : !past && invoiceable(booking, total) ? "later" : null;
  /** Still to pay once the deposit is there, or on Free, where only gift cards count as paid. */
  const later = booking.totalMinor !== null && !booking.packageRootId && (booking.paymentStatus === "deposit_paid" || (booking.paymentStatus === "none" && booking.giftMinor > 0)) ? total - booking.amountPaidMinor : 0;
  const payment = cancelled && ["due", "pay_at_visit", "none"].includes(booking.paymentStatus) ? null
    : booking.paymentStatus === "none" ? (booking.giftMinor ? (later > 0 ? t("{amount} left to pay", { amount: money(later) }) : t("Paid")) : null)
    : booking.paymentStatus === "paid" ? t("Paid")
    : booking.paymentStatus === "pay_at_visit" ? t("{amount} at your visit", { amount: money(outstanding) })
    : booking.paymentStatus === "deposit_paid" ? t("Deposit paid")
    : isDeposit ? t("{amount} deposit due", { amount: money(outstanding) }) : t("{amount} due", { amount: money(outstanding) });
  const minutes = Math.round((booking.endAt.getTime() - booking.startAt.getTime()) / 60_000);
  const payWith = cancelled ? [] : await payOptions(business, booking);
  const direct = await manualPayState(business, booking);
  const payFlash: Record<string, { tone: string; text: string }> = {
    paid: { tone: "border-success/40 bg-success/10", text: t("Payment received. Thank you!") },
    pending: { tone: "border-accent/50 bg-accent/10", text: t("Your payment is being confirmed. This page shows it as paid once it arrives.") },
    failed: { tone: "border-alert/40 bg-alert/5", text: t("The payment didn’t go through, and no money was taken. You can try again.") },
    unavailable: { tone: "border-alert/40 bg-alert/5", text: t("Online payment isn’t available for this booking right now.") },
  };
  const flash = typeof pay === "string" ? payFlash[pay] : undefined;

  // Clinic queue: the live line and the patient's WhatsApp switch.
  const inQueue = business.clinicQueueEnabled && service.kind === "one_on_one";
  const queue = inQueue ? await patientQueueState(booking, business) : null;
  const whatsappOn = inQueue && !!client.phone && booking.whatsappOptIn && !(await isOptedOut(client.phone, business.id));
  const showWhatsapp = inQueue && !!client.phone && !cancelled && !past;

  // Pro: the business's own thank-you page, for a booking just made. A client who still has to pay online stays here to pay.
  const redirectTo = hasPro(business) && isNew === "1" && !cancelled && service.redirectUrl && booking.paymentStatus !== "due"
    ? redirectTarget(service.redirectUrl, service.redirectWithDetails, {
        code: String(booking.code),
        startAt: booking.startAt,
        endAt: booking.endAt,
        service: service.name,
        status: booking.status,
        clientName: client.name,
        clientEmail: client.email,
      })
    : null;

  return (
    <Brand business={business} t={t}>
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
            ? t("This booking is cancelled")
            : pending
              ? t("Request sent!")
              : isNew
                ? t("You’re booked for {date} at {time} ({zone}).", { date: t.longDate(booking.startAt, tz), time: t.time(booking.startAt, tz), zone: zoneLabel(booking.startAt, tz) })
                : t("Your booking")}
        </h1>
        {pending ? (
          <p className="mt-2 text-muted">
            {business.contactMode === "email"
              ? t("{name} will confirm your time by email.", { name: business.name })
              : business.contactMode === "whatsapp"
                ? t("{name} will confirm your time, usually on WhatsApp.", { name: business.name })
                : t("{name} will confirm your time.", { name: business.name })}
          </p>
        ) : null}
        {redirectTo ? <AfterBookingRedirect url={redirectTo} business={business.name} /> : null}
      </div>

      {review || mayReview ? (
        // Starts afresh once a review is saved or deleted.
        <ReviewCard
          key={review?.updatedAt.toISOString() ?? "new"}
          token={token}
          business={business.name}
          review={review && { rating: review.rating, body: review.body, name: review.name, status: reviewSettings(business) ? review.status : "off", reply: review.reply }}
          canWrite={mayReview}
          checkFirst={!!reviewSettings(business)?.checkFirst}
          link={reviewSettings(business)?.link ?? null}
          suggestedName={publicName(client.name)}
        />
      ) : null}

      {series.length > 0 && <section className="card mt-6 space-y-3 p-5">
        <h2 className="font-bold">{t("Your weekly appointments")}</h2>
        <p className="text-sm text-muted">{t("Open a visit to manage it separately. Keep these links private.")}</p>
        {series.map((s) => <Link key={s.manageToken} href={`/b/${s.manageToken}`} className="block text-sm font-semibold text-brand">
          {t.date(s.startAt,tz)} · {t.time(s.startAt,tz)} {s.status === "cancelled" ? `· ${t("Cancelled")}` : s.status === "pending_approval" ? `· ${t("Requested")}` : ""} {s.manageToken === token ? `· ${t("This visit")}` : t.dir === "rtl" ? "←" : "→"}
        </Link>)}
      </section>}
      {root && pack && (
        <section className="card mt-6 space-y-3 p-5">
          <h2 className="font-bold">{t("Your package · {left} of {size} sessions left", { left: pack.remaining, size: root.packageSize! })}</h2>
          <p className="text-sm text-muted">{t("Save this private link to manage all sessions. Cancelling before a session starts returns the credit.")}</p>
          {pack.sessions.map((s) => (
            <Link key={s.manageToken} href={`/b/${s.manageToken}`} className="block text-sm font-semibold text-brand">
              {t.date(s.startAt, tz)} · {t.time(s.startAt, tz)} {s.status === "pending_approval" ? t("(requested)") : ""} {s.manageToken === token ? `· ${t("This session")}` : t.dir === "rtl" ? "←" : "→"}
            </Link>
          ))}
          {pack.canBook ? (
            <Link className="btn-primary" href={`/b/${root.manageToken}?next=1`}>{t("Book next session")}</Link>
          ) : pack.remaining > 0 && (!cancelled || pack.paid) ? (
            <p className="text-sm font-semibold">{pack.paid ? t("Waiting for your first booking to be approved.") : t("Remaining sessions unlock when full payment is confirmed.")}</p>
          ) : null}
        </section>
      )}

      {queue ? (
        <LiveQueue
          token={booking.manageToken}
          initial={queue}
          dateLabel={booking.queueDate ? t.date(booking.startAt, business.timezone) : null}
        />
      ) : null}

      {moved && !cancelled ? (
        <p role="status" data-testid="moved-flash" className="mt-6 rounded-[12px] border border-success/40 bg-success/10 p-3 text-sm font-semibold">
          {t("Your booking has moved to {date} at {time}.", { date: t.longDate(booking.startAt, tz), time: t.time(booking.startAt, tz) })}
          {" "}
          {booking.status === "pending_approval" ? t("{name} will confirm it.", { name: business.name }) : t("We’ve emailed you the new details.")}
        </p>
      ) : null}

      {flash ? (
        <p role="status" data-testid="pay-flash" className={`mt-6 rounded-[12px] border p-3 text-sm font-semibold ${flash.tone}`}>
          {flash.text}
        </p>
      ) : null}

      <div className="card mt-6 p-5">
        <dl className="space-y-3 text-[15px]">
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{t("Service")}</dt>
            <dd className="text-end font-semibold">
              {service.name}
              {extras.map((x) => <span key={x.id} className="block text-sm font-normal" data-testid="booked-extra">+ {extraName(x)}</span>)}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{t("When")}</dt>
            <dd className="text-end font-semibold">
              {t.date(booking.startAt, tz)}{t.comma}{t.time(booking.startAt, tz)}
              <span className="block text-xs font-normal text-muted">
                <span className="font-mono">{zoneLabel(booking.startAt, tz)}</span>
                {otherZone ? ` · ${t("{time} for {name}", { time: t.time(booking.startAt, business.timezone), name: business.name })}` : ""}
              </span>
            </dd>
          </div>
          {minutes !== service.durationMinutes && minutes > 0 ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{t("Length")}</dt>
              <dd className="text-end font-semibold">{t.duration(minutes)}</dd>
            </div>
          ) : null}
          {staff ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{t("With")}</dt>
              <dd className="text-end font-semibold">{t.list(data.hosts.map((h) => h.name))}</dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{t("Booking")}</dt>
            <dd className="text-end font-semibold">#{booking.code}</dd>
          </div>
          {booking.totalMinor !== null && (booking.giftMinor > 0 || taxOnTop(booking.tax) || (booking.paymentStatus !== "none" && (isDeposit || extrasPrice(extras) > 0))) ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{t("Total")}</dt>
              <dd className="text-end font-semibold" data-testid="booking-total">
                {money(total)}
                {booking.taxMinor > 0 ? <span className="block text-sm font-normal text-muted" data-testid="booking-tax">{t("including {tax}", { tax: taxText(booking.tax, business.currency, 1, t) })}</span> : null}
              </dd>
            </div>
          ) : null}
          {booking.giftMinor > 0 ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{t("Gift card")}</dt>
              <dd className="text-end font-semibold" data-testid="booking-gift">{t.keep(`−${money(booking.giftMinor)}`)}</dd>
            </div>
          ) : null}
          {payment ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{t("Payment")}</dt>
              <dd className="text-end font-semibold" data-testid="booking-payment">
                {payment}
                {booking.paymentStatus === "deposit_paid" && later > 0 && !cancelled ? <span className="block text-sm font-normal text-muted">{t("{amount} left to pay", { amount: money(later) })}</span> : null}
              </dd>
            </div>
          ) : null}
        </dl>
        {back ? (
          <p className="mt-4 rounded-[10px] bg-success/10 p-3 text-sm" data-testid="gift-back">
            {rich(t, "{amount} is back on the gift card.", { amount: <strong>{money(back.amountMinor)}</strong> })} {back.usable ? t("You can use it for another time.") : t("That card can’t be used any more, so please ask {name} about the money.", { name: business.name })}
          </p>
        ) : null}
        {payWith.length ? (
          <div className="mt-4 space-y-2 border-t border-line pt-4" data-testid="pay-online">
            <p className="text-sm font-semibold">
              {isDeposit ? t("Pay the deposit to hold this time") : t("Pay now to hold this time")}: {t.money(outstanding, business.currency)}
            </p>
            {payWith.includes("stripe") ? (
              <form action="/api/payments/checkout" method="post">
                <input type="hidden" name="token" value={booking.manageToken} />
                <input type="hidden" name="provider" value="stripe" />
                <button type="submit" className="btn-primary w-full">
                  <CreditCard size={18} /> {t("Pay {amount} by card", { amount: t.money(outstanding, business.currency) })}
                </button>
              </form>
            ) : null}
            {payWith.includes("paypal") ? (
              <form action="/api/payments/checkout" method="post">
                <input type="hidden" name="token" value={booking.manageToken} />
                <input type="hidden" name="provider" value="paypal" />
                <button type="submit" className="btn w-full bg-[#ffc439] font-bold text-[#003087] hover:bg-[#f2b72f]">
                  {t("Pay with PayPal")}
                </button>
              </form>
            ) : null}
            <p className="text-xs text-muted">{t("Secure checkout by {name}. Your card details go straight to them.", { name: payWith.map((p) => (p === "stripe" ? "Stripe" : "PayPal")).join(t(" or ")) })}</p>
          </div>
        ) : booking.paymentStatus === "due" && !cancelled && !direct.methods.length ? (
          <p className="mt-4 rounded-[10px] bg-accent/15 p-3 text-sm">
            {business.paymentInstructions
              ? `${isDeposit ? t("To hold this time, pay the deposit") : t("To hold this time, pay now")}: ${business.paymentInstructions}`
              : t("{name} will send you payment details to hold this time.", { name: business.name })}
          </p>
        ) : null}
      </div>

      {direct.latest?.status === "pending" && !cancelled ? (
        <div className="card mt-6 flex gap-3 p-5" data-testid="claim-waiting">
          <Hourglass className="mt-0.5 shrink-0 text-accent" size={22} />
          <div>
            <p className="font-semibold">{t("{name} is checking your payment", { name: business.name })}</p>
            <p className="mt-1 text-sm text-muted">
              {t("You said you paid {amount} by {method}. This page shows it as paid once they confirm.", { amount: t.money(direct.latest.amountMinor, direct.latest.currency), method: direct.latest.methodLabel })}
            </p>
          </div>
        </div>
      ) : null}

      {direct.canPay && !cancelled ? (
        <section className="card mt-6 p-5" data-testid="pay-direct">
          {direct.latest?.status === "rejected" ? (
            <p role="alert" className="mb-4 rounded-[10px] border border-alert/40 bg-alert/5 p-3 text-sm" data-testid="claim-rejected">
              {t("{name} couldn’t find your payment by {method}. Please check the details below and try again, or message them.", { name: business.name, method: direct.latest.methodLabel })}
            </p>
          ) : null}
          <h2 className="font-bold">{payWith.length ? t("Or pay directly") : t("Pay {name} directly", { name: business.name })}</h2>
          <p className="mt-1 text-sm text-muted">
            {isDeposit
              ? t("Send {amount} (the deposit) to hold this time, then tap “I’ve paid”. Add booking #{code} as the note if your app asks.", { amount: money(outstanding), code: booking.code })
              : t("Send {amount} to hold this time, then tap “I’ve paid”. Add booking #{code} as the note if your app asks.", { amount: money(outstanding), code: booking.code })}
          </p>
          <PayMethods methods={direct.methods} amountMinor={outstanding} currency={business.currency} reference={String(booking.code)} email={client.email} />
          {direct.claimsUsed ? (
            <p className="mt-4 text-sm">{t("Please message {name} about your payment.", { name: business.name })}</p>
          ) : (
            <ClaimForm token={booking.manageToken} methods={direct.methods.map((m) => ({ id: m.id, label: m.label }))} business={business.name} />
          )}
        </section>
      ) : null}

      {invoice || invoiceWay ? (
        <InvoiceCard
          token={booking.manageToken}
          invoice={invoice ? { label: invoice.label, url: invoiceUrl(business, invoice) } : null}
          way={invoiceWay}
          buyer={invoice?.buyer ?? booking.billTo ?? { name: client.name, details: "" }}
        />
      ) : null}

      {showWhatsapp ? <WhatsappUpdates token={booking.manageToken} on={whatsappOn} /> : null}

      {!cancelled ? (
        <div className="mt-6 space-y-3">
          {booking.meetingUrl && !past ? (
            <a href={booking.meetingUrl} target="_blank" rel="noopener noreferrer" className="btn-primary w-full" data-testid="join-meeting">
              <Video size={18} /> {t("Join on {name}", { name: meetingLabel(booking.meetingProvider) })}
            </a>
          ) : null}
          {messageBusiness ? (
            <a href={messageBusiness} target="_blank" rel="noopener noreferrer" className="btn-whatsapp w-full">
              <WhatsAppIcon /> {t("Message {name} on WhatsApp", { name: business.name })}
            </a>
          ) : null}
          {!past ? (
            <a href={`/b/${booking.manageToken}/invite.ics`} className="btn-secondary w-full">
              <CalendarPlus size={18} /> {t("Add to calendar")}
            </a>
          ) : null}
          {business.address ? (
            <a
              href={business.mapsUrl ?? `https://maps.google.com/?q=${encodeURIComponent(business.address)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary w-full"
            >
              <MapPin size={18} /> {t("Get directions")}
            </a>
          ) : null}
          {!past ? (
            <div className="space-y-2 pt-4">
              {canMove.ok ? (
                <Link href={`/b/${booking.manageToken}/reschedule`} className="btn-secondary w-full" data-testid="reschedule">
                  <CalendarClock size={18} /> {t("Change time")}
                </Link>
              ) : null}
              {canCancel.ok && (!pack || (booking.startAt > new Date() && booking.attendance === "unknown")) ? (
                <CancelButton
                  token={booking.manageToken}
                  note={business.policyText?.trim() || null}
                  gift={givesBack(booking) ? t("{amount} goes back on the gift card.", { amount: money(booking.giftMinor) }) : null}
                />
              ) : null}
              {!canMove.ok || !canCancel.ok ? (
                <p className="rounded-[12px] bg-canvas p-3 text-center text-sm text-muted" data-testid="change-blocked">
                  {!canMove.ok && !canCancel.ok && canMove.reason === canCancel.reason
                    ? blockedMessage("both", canMove, rules, business.name, t)
                    : [!canMove.ok ? blockedMessage("reschedule", canMove, rules, business.name, t) : null, !canCancel.ok ? blockedMessage("cancel", canCancel, rules, business.name, t) : null]
                        .filter(Boolean)
                        .join(" ")}
                </p>
              ) : null}
              {!canMove.ok && rescheduleLink ? (
                <a href={rescheduleLink} target="_blank" rel="noopener noreferrer" className="btn-ghost btn-sm w-full">
                  {t("Ask {name} on WhatsApp", { name: business.name })}
                </a>
              ) : null}
              {policy ? (
                <details className="rounded-[12px] border border-line bg-surface p-3 text-sm" data-testid="policy">
                  <summary className="cursor-pointer font-semibold">{t("Cancellation and change policy")}</summary>
                  <ul className="mt-2 space-y-0.5 text-muted">
                    {policy.lines.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                  {policy.text ? <p className="mt-2 whitespace-pre-line text-muted" dir="auto">{policy.text}</p> : null}
                </details>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        // Not a Link: the public page has tags. See booking-tags.tsx.
        <a href={`/${business.slug}`} className="btn-primary mt-6 w-full">
          {t("Book another time")}
        </a>
      )}
    </Brand>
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
