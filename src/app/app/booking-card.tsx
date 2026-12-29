import { hasPro } from "@/lib/access";
import { meetingLabel } from "@/lib/meetings";
import { Banknote, Check, Clock, FileText, Gift, ImageIcon, MessageCircle, Phone, ReceiptText, Star, UserX, X, Video } from "lucide-react";
import type { Business, Language } from "@/db/schema";
import { ConfirmButton } from "@/components/confirm-button";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { bookingTotal, isDeposit } from "@/lib/booking-price";
import { extrasText } from "@/lib/extras";
import { invoiceable } from "@/lib/invoices";
import { formatMoney } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { canReview } from "@/lib/reviews";
import { taxFor, taxNames } from "@/lib/tax";
import { formatDate, formatTime } from "@/lib/time";
import type { AgendaItem } from "@/server/owner";
import { bookingVars, messageLink, type SavedTemplates } from "@/server/messages";
import {
  approveBooking,
  cancelOwnedBooking,
  decidePaymentClaim,
  recordPayment,
  setAttendance,
  takeOffGiftCard,
} from "./actions";
import { DoneBy } from "./done-by";
import { GiftField } from "./gift-field";
import { MakeInvoice } from "./invoices/forms";

function PaymentBadge({ item, currency }: { item: AgendaItem; currency: string }) {
  const { booking } = item;
  const outstanding = Math.max(0, booking.amountDueMinor - booking.amountPaidMinor);
  // Nobody has to pay for a visit that's off.
  if (booking.status === "cancelled" && (booking.paymentStatus === "due" || booking.paymentStatus === "pay_at_visit")) return null;
  switch (booking.paymentStatus) {
    case "none":
      return null;
    case "paid":
      return <span className="badge bg-success/10 text-success">Paid</span>;
    case "deposit_paid":
      return <span className="badge bg-success/10 text-success">Deposit paid</span>;
    case "pay_at_visit":
      return <span className="badge bg-canvas text-ink">{formatMoney(outstanding, currency)} at visit</span>;
    case "due":
      return (
        <span className="badge bg-accent/20 text-ink">
          {formatMoney(outstanding, currency)} {isDeposit(booking, item.service) ? "deposit due" : "due"}
        </span>
      );
  }
}

function AttendanceBadge({ attendance }: { attendance: AgendaItem["booking"]["attendance"] }) {
  if (attendance === "arrived") return <span className="badge bg-success text-white">Arrived</span>;
  if (attendance === "late") return <span className="badge bg-accent text-night">Late</span>;
  if (attendance === "no_show") return <span className="badge bg-alert text-white">No-show</span>;
  return null;
}

export function BookingCard({
  item,
  business,
  templates,
  language,
  noShows = 0,
  showDate = false,
  showAttendance = true,
  bare = false,
  team = [],
  now,
}: {
  item: AgendaItem;
  business: Business;
  templates: SavedTemplates;
  language: Language;
  noShows?: number;
  showDate?: boolean;
  showAttendance?: boolean;
  /** Inside an expanded list row: no card frame and no time column. */
  bare?: boolean;
  /** Who could have done it. Empty without a team. */
  team?: { id: string; name: string }[];
  now: Date;
}) {
  const { booking, client, service, staffName } = item;
  const tz = business.timezone;
  const vars = bookingVars(business, service, booking, client);
  const pending = booking.status === "pending_approval";
  const cancelled = booking.status === "cancelled";
  const confirmLink = messageLink("owner_confirm", vars, client.phone, templates, language);
  const payLink =
    booking.paymentStatus === "due" ? messageLink("payment_due", vars, client.phone, templates, language) : null;

  const reviewLink = client.phone && !item.reviewed && canReview(business, booking, now)
    ? messageLink("review_request", { ...vars, link: `${vars.link}#review` }, client.phone, templates, language)
    : null;

  const total = booking.packageRootId ? 0 : bookingTotal(booking, service);
  const toPay = total - booking.amountPaidMinor;
  const taxSince = booking.tax ? null : taxFor(business, service);

  const Root = bare ? "div" : "li";
  return (
    <Root className={bare ? "" : `card overflow-hidden ${cancelled ? "opacity-60" : ""}`}>
      <div className="flex gap-3 p-4">
        <div className={bare ? "hidden" : "w-20 shrink-0"}>
          <p className="font-mono text-[16px] font-medium leading-tight">{formatTime(booking.startAt, tz)}</p>
          <p className="font-mono text-xs text-muted">to {formatTime(booking.endAt, tz)}</p>
          {showDate ? <p className="mt-1 text-xs font-semibold text-brand">{formatDate(booking.startAt, tz)}</p> : null}
        </div>
        {bare ? null : <span className="w-1 shrink-0 rounded-full" style={{ background: service.color }} />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="font-bold">{client.name}</p>
            {noShows > 0 ? (
              <span className="badge bg-alert/10 text-alert">
                <UserX size={12} /> {noShows} no-show{noShows > 1 ? "s" : ""}
              </span>
            ) : null}
          </div>
          <p className="text-sm text-muted">
            {service.name}
            {staffName ? ` · ${staffName}` : ""} · #{booking.code}
          </p>
          {booking.extras?.length ? <p className="text-sm font-semibold" data-testid="booking-extras">+ {extrasText(booking.extras)}</p> : null}
          <p className="text-xs text-muted">
            {[formatPhone(client.phone), client.email].filter(Boolean).join(" · ")}
            {booking.inviteeTimezone && booking.inviteeTimezone !== business.timezone
              ? ` · client in ${booking.inviteeTimezone.replace(/_/g, " ")}`
              : ""}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {pending ? <span className="badge bg-accent text-night">Awaiting approval</span> : null}
            {cancelled ? <span className="badge bg-line text-ink">Cancelled</span> : null}
            <AttendanceBadge attendance={booking.attendance} />
            {hasPro(business) && <PaymentBadge item={item} currency={business.currency} />}
            {booking.giftMinor ? (
              <span className="badge bg-success/10 text-success" data-testid="gift-badge"><Gift size={11} /> Gift card {formatMoney(booking.giftMinor, business.currency)}</span>
            ) : null}
            {item.invoice ? (
              <a href={`/app/invoices?q=${encodeURIComponent(item.invoice.label)}`} className="badge bg-tint text-brand hover:underline" data-testid="invoice-badge"><FileText size={11} /> {item.invoice.label}</a>
            ) : null}
            {booking.packageSize || booking.packageRootId ? (
              <a href={`/b/${booking.manageToken}`} target="_blank" rel="noopener noreferrer" className="badge bg-tint text-brand">
                {booking.packageSize ? `Package · ${booking.packageSize} sessions` : "Package session"} ↗
              </a>
            ) : null}
            {booking.source === "walk_in" ? <span className="badge bg-tint text-brand">Walk-in</span> : null}
            {booking.source === "poll" ? <span className="badge bg-tint text-brand">Meeting poll</span> : null}
            {booking.source === "phone" ? (
              <span className="badge bg-tint text-brand">
                <Phone size={11} /> Phone
              </span>
            ) : null}
            {booking.clientConfirmedAt ? <span className="badge bg-success/10 text-success">Client confirmed</span> : null}
            {booking.rescheduledAt && booking.previousStartAt && !cancelled ? (
              <span className="badge bg-tint text-brand" data-testid="moved-badge" title={booking.rescheduleReason ?? undefined}>
                Moved by client · was {formatDate(booking.previousStartAt, tz)} {formatTime(booking.previousStartAt, tz)}
              </span>
            ) : null}
            {booking.meetingUrl && !cancelled ? (
              <a href={booking.meetingUrl} target="_blank" rel="noopener noreferrer" className="badge bg-tint text-brand hover:underline">
                <Video size={11} /> {meetingLabel(booking.meetingProvider, true)} link
              </a>
            ) : null}
          </div>
          {booking.answers && Object.keys(booking.answers).length > 0 ? (
            <dl className="mt-2 space-y-1 rounded-[8px] bg-canvas px-2.5 py-1.5 text-sm">
              {Object.entries(booking.answers).map(([q, a]) => (
                <div key={q}>
                  <dt className="inline font-semibold">{q.toLowerCase() === "notes" ? "Notes" : q}: </dt>
                  <dd className="inline break-words">
                    {/^https?:\/\/\S+$/.test(a) ? (
                      <a href={a} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-brand hover:underline">{a}</a>
                    ) : (
                      a
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          {booking.guestEmails?.length ? (
            <p className="mt-2 text-sm text-muted" data-testid="booking-guests">Guests: {booking.guestEmails.join(", ")}</p>
          ) : null}
          {booking.notes ? <p className="mt-2 text-sm text-muted">Note: {booking.notes}</p> : null}
          {booking.rescheduleReason && !cancelled ? <p className="mt-2 text-sm text-muted">Why moved: {booking.rescheduleReason}</p> : null}
          {cancelled && booking.cancelReason ? (
            <p className="mt-2 text-sm text-muted" data-testid="cancel-reason">
              Why cancelled: {booking.cancelReason}
            </p>
          ) : null}
          {item.claim ? (
            <div className="mt-3 rounded-[10px] border border-accent/60 bg-accent/10 p-3 text-sm" data-testid="payment-claim">
              <p className="flex items-center gap-1.5 font-bold">
                <ReceiptText size={15} /> Payment to check
              </p>
              <p className="mt-1">
                {client.name} says they paid {formatMoney(item.claim.amountMinor, item.claim.currency)} by {item.claim.method}
                {item.claim.reference ? (
                  <>
                    {" "}
                    · Ref <span className="font-mono font-semibold">{item.claim.reference}</span>
                  </>
                ) : null}
                .
              </p>
              <p className="mt-0.5 text-xs text-muted">Check your account before you confirm. CalBuz doesn’t see the money.</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {item.claim.hasProof ? (
                  <a href={`/app/payments/proof/${item.claim.id}`} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">
                    <ImageIcon size={15} /> Screenshot
                  </a>
                ) : null}
                <form action={decidePaymentClaim.bind(null, item.claim.id, "confirmed")}>
                  <button className="btn-primary btn-sm">
                    <Check size={15} /> Confirm payment
                  </button>
                </form>
                <form action={decidePaymentClaim.bind(null, item.claim.id, "rejected")}>
                  <ConfirmButton
                    message={`Mark ${client.name}'s payment as not received? They'll be asked to pay again.`}
                    className="btn-ghost btn-sm text-muted hover:text-alert"
                  >
                    <X size={15} /> Not received
                  </ConfirmButton>
                </form>
              </div>
            </div>
          ) : null}
        </div>
        {!cancelled && client.phone ? (
          <a
            href={confirmLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-whatsapp/15 text-[#128C4A] hover:bg-whatsapp/25"
            aria-label={`Message ${client.name} on WhatsApp`}
            title="Send confirmation on WhatsApp"
          >
            <WhatsAppIcon size={20} />
          </a>
        ) : null}
      </div>

      {!cancelled ? (
        <div className="flex flex-wrap gap-2 border-t border-line bg-canvas/50 px-4 py-2.5">
          {pending ? (
            <>
              <form action={approveBooking.bind(null, booking.id)}>
                <button className="btn-primary btn-sm">
                  <Check size={15} /> Approve
                </button>
              </form>
              <form action={cancelOwnedBooking.bind(null, booking.id)}>
                <ConfirmButton message={`Decline ${client.name}'s request?`} className="btn-danger btn-sm">
                  <X size={15} /> Decline
                </ConfirmButton>
              </form>
            </>
          ) : showAttendance ? (
            booking.attendance === "unknown" ? (
              <>
                <form action={setAttendance.bind(null, booking.id, "arrived")}>
                  <button className="btn-sm btn border border-success/30 bg-surface text-success hover:bg-success/5">
                    <Check size={15} /> Arrived
                  </button>
                </form>
                <form action={setAttendance.bind(null, booking.id, "late")}>
                  <button className="btn-secondary btn-sm">
                    <Clock size={15} /> Late
                  </button>
                </form>
                <form action={setAttendance.bind(null, booking.id, "no_show")}>
                  <button className="btn-danger btn-sm">
                    <UserX size={15} /> No-show
                  </button>
                </form>
              </>
            ) : (
              <form action={setAttendance.bind(null, booking.id, "unknown")}>
                <button className="btn-ghost btn-sm">Undo check-in</button>
              </form>
            )
          ) : null}

          {!pending && team.length && !item.together && booking.startAt <= now ? (
            <DoneBy bookingId={booking.id} current={booking.staffId && staffName ? { id: booking.staffId, name: staffName } : null} team={team} />
          ) : null}
          {hasPro(business) && booking.paymentStatus === "due" && !item.claim ? (
            <>
              {payLink && client.phone ? (
                <a href={payLink} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">
                  <MessageCircle size={15} /> {isDeposit(booking, service) ? "Ask for deposit" : "Ask for payment"}
                </a>
              ) : null}
              <form action={recordPayment.bind(null, booking.id, "deposit")}>
                <button className="btn-secondary btn-sm">
                  <Banknote size={15} /> {isDeposit(booking, service) ? "Deposit received" : "Payment received"}
                </button>
              </form>
            </>
          ) : null}
          {hasPro(business) && (booking.paymentStatus === "pay_at_visit" || booking.paymentStatus === "deposit_paid") ? (
            <form action={recordPayment.bind(null, booking.id, "full")}>
              <button className="btn-secondary btn-sm">
                <Banknote size={15} /> Paid in full
              </button>
            </form>
          ) : null}
          {item.giftCards && toPay > 0 ? <GiftField bookingId={booking.id} /> : null}
          {booking.giftMinor ? (
            <form action={takeOffGiftCard.bind(null, booking.id)}>
              <ConfirmButton message={`Put ${formatMoney(booking.giftMinor, business.currency)} back on the gift card? ${client.name} then pays another way.`} className="btn-ghost btn-sm text-muted">
                <Gift size={15} /> Take gift card off
              </ConfirmButton>
            </form>
          ) : null}
          {business.invoicing && invoiceable(booking, total) ? (
            <MakeInvoice
              bookingId={booking.id}
              made={!!item.invoice}
              buyer={booking.billTo ?? item.lastBillTo ?? { name: client.name, details: "" }}
              note={business.invoicing.note ?? ""}
              email={client.email}
              taxChoice={taxSince?.lines.length ? { names: taxNames(taxSince), total: formatMoney(total, business.currency) } : null}
            />
          ) : null}
          {reviewLink ? (
            <a href={reviewLink} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">
              <Star size={15} /> Ask for a review
            </a>
          ) : null}
          {!pending ? (
            <form action={cancelOwnedBooking.bind(null, booking.id)} className="ml-auto">
              <ConfirmButton
                message={`Cancel ${client.name}'s ${service.name} booking?`}
                className="btn-ghost btn-sm text-muted hover:text-alert"
              >
                Cancel
              </ConfirmButton>
            </form>
          ) : null}
        </div>
      ) : null}
    </Root>
  );
}
