import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Clock3, Info, ShieldCheck, XCircle } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { PageSkeleton } from "@/components/page-header";
import { eventLabel } from "@/lib/event-labels";
import { shortId } from "@/lib/mask";
import { formatMoney } from "@/lib/money";
import { roleCan } from "@/lib/staff-roles";
import { zoneLabel } from "@/lib/time";
import { bookingDetail, listEvents } from "@/server/admin/queries";
import { mailTransportName } from "@/server/email";
import { requireStaff } from "@/server/staff";
import { KV, Mono, NotConnected, Panel, Pill, localTime, utc } from "../../ui";
import { WhatsappReminderButton } from "./reminder-button";

export const metadata: Metadata = { title: "Booking" };

type Params = Promise<{ id: string }>;

interface Step {
  at: Date;
  label: string;
  detail: string;
  state: "ok" | "failed" | "info" | "pending";
  source: "event" | "record";
}

const ICON = { ok: CheckCircle2, failed: XCircle, info: Info, pending: Clock3 };
const ICON_CLASS = { ok: "text-success", failed: "text-alert", info: "text-brand", pending: "text-muted" };

async function BookingPage({ params, searchParams }: { params: Params; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireStaff("bookings.view", "admin.booking");
  const { id } = await params;
  const rawBack = (await searchParams).back;
  // Only a query string for the bookings list, so this can't send anyone elsewhere.
  const backHref = typeof rawBack === "string" && /^\?[\w=&%.:+-]{0,400}$/.test(rawBack) ? `/admin/bookings${rawBack}` : "/admin/bookings";
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await bookingDetail(id);
  if (!data) notFound();
  const { booking: b, business, service } = data;
  const events = await listEvents({ targetType: "booking", targetId: b.id, limit: 50 });

  // History: recorded events first; the booking's own timestamps fill in what happened before events were recorded.
  const steps: Step[] = events.rows.map(({ event: e }) => ({
    at: e.occurredAt,
    label: eventLabel(e.key, e.result),
    detail: [
      e.reasonCode,
      typeof e.metadata.by === "string" ? `by ${e.metadata.by}` : null,
      typeof e.metadata.attendance === "string" ? `marked ${e.metadata.attendance}` : null,
      typeof e.metadata.transport === "string" ? (e.metadata.transport === "log" ? "server log only, not delivered" : "sent by SMTP") : null,
      `${e.actorType}${e.actorId && e.actorType === "worker" ? ` · ${e.actorId}` : ""}`,
    ]
      .filter(Boolean)
      .join(" · "),
    state: e.result === "ok" ? "ok" : e.result === "failed" ? "failed" : "info",
    source: "event",
  }));
  const has = (key: string) => events.rows.some((r) => r.event.key === key && r.event.result === "ok");
  if (!has("booking.created")) {
    steps.push({ at: b.createdAt, label: b.status === "pending_approval" ? "Booking requested" : "Booking created", detail: `${b.source.replace("_", " ")} · from the booking record`, state: "ok", source: "record" });
  }
  if (b.confirmationEmailAt && !has("messaging.confirmation_email")) {
    steps.push({ at: b.confirmationEmailAt, label: "Confirmation email claimed", detail: "from the booking record (delivery not recorded)", state: "ok", source: "record" });
  }
  if (b.reminderEmailAt && !has("messaging.reminder_email")) {
    steps.push({ at: b.reminderEmailAt, label: "Reminder email claimed", detail: "from the booking record", state: "ok", source: "record" });
  }
  if (b.reminderOpenedAt) steps.push({ at: b.reminderOpenedAt, label: "WhatsApp reminder opened by host", detail: "from the booking record", state: "info", source: "record" });
  if (b.clientConfirmedAt) steps.push({ at: b.clientConfirmedAt, label: "Client confirmed attendance", detail: "marked by the host", state: "ok", source: "record" });
  if (b.cancelledAt && !has("booking.cancelled")) steps.push({ at: b.cancelledAt, label: "Booking cancelled", detail: "from the booking record", state: "info", source: "record" });
  steps.sort((x, y) => x.at.getTime() - y.at.getTime());

  const now = new Date();
  const ended = b.endAt < now;
  const tz = business.timezone;
  const waConsent = b.reminderConsent || b.whatsappOptIn;
  const reminderBlocked =
    b.status !== "confirmed"
      ? "Only confirmed bookings get a reminder."
      : b.startAt <= now
        ? "The appointment has already started."
        : !data.clientHasPhone
          ? "The client has no phone number."
          : !waConsent
            ? "The client didn't agree to WhatsApp messages."
            : null;
  const summary = [
    `Booking ${shortId(b.id)} (#${b.code}) · workspace ${shortId(business.id)}`,
    `Status ${b.status}, source ${b.source}, attendance ${b.attendance}`,
    `Starts ${b.startAt.toISOString()} (${zoneLabel(b.startAt, tz)})`,
    ...steps.map((s) => `${s.at.toISOString()}  ${s.label}${s.state === "failed" ? " [FAILED]" : ""}`),
  ].join("\n");

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-1 text-[14px] text-muted">
        <Link href={backHref} className="hover:text-ink" data-testid="back-to-list">Bookings</Link> / <Mono title={b.id}>{shortId(b.id)}</Mono>
      </nav>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[34px] font-bold tracking-[-0.02em]">Booking #{b.code}</h1>
          <p className="mt-1 text-muted">
            <Link href={`/admin/customers/${business.id}`} className="font-bold hover:text-brand">{business.name}</Link> · <Mono>{shortId(business.id)}</Mono> · history in UTC
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {roleCan(ctx.staff.role, "bookings.diagnose") ? (
            <Link
              href={`/admin/bookings/slot-check?workspace=${business.id}&service=${service.id}&date=${new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(b.startAt)}&time=${new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(b.startAt)}`}
              className="btn-secondary btn-sm"
            >
              Check this slot
            </Link>
          ) : null}
          <CopyButton text={summary} label="Copy summary" />
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Panel title="Booking history" action={<Pill tone="info">{steps.length} steps</Pill>}>
          <ol className="relative">
            {steps.map((s, i) => {
              const Icon = ICON[s.state];
              return (
                <li key={i} className="relative flex gap-3 pb-5 last:pb-0">
                  {i < steps.length - 1 ? <span className="absolute left-[11px] top-7 h-[calc(100%-1.5rem)] w-px bg-line" aria-hidden /> : null}
                  <Icon size={23} className={`shrink-0 ${ICON_CLASS[s.state]}`} aria-label={s.state} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-bold">{s.label}</p>
                      <Mono>{utc(s.at)}</Mono>
                    </div>
                    <p className="text-[13px] text-muted">
                      {s.detail}
                      {s.source === "record" ? <span className="ml-1.5 rounded-[6px] bg-line/70 px-1.5 py-0.5 text-[11px]">record</span> : null}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="mt-4 border-t border-line pt-3 text-[13px] text-muted">
            Trace <Mono>bk_{b.id.slice(0, 8)}</Mono> ·{" "}
            <Link href={`/admin/activity?q=${b.id}`} className="font-bold text-brand">Related activity</Link>. Steps marked &ldquo;record&rdquo; come from the booking&rsquo;s own timestamps (before event logging, or not logged as events).
          </p>
        </Panel>

        <div className="space-y-4">
          <Panel title="Booking">
            <KV
              rows={[
                ["Current status", <Pill key="s" tone={b.status === "confirmed" ? "good" : b.status === "cancelled" ? "neutral" : "warn"}>{b.status.replace("_", " ")}</Pill>],
                ["Service", `${service.name} · ${service.durationMinutes} min`],
                ["Starts (UTC)", <Mono key="u">{utc(b.startAt)}</Mono>],
                ["Starts (business)", <Mono key="l">{localTime(b.startAt, tz)} · {zoneLabel(b.startAt, tz)}</Mono>],
                ["Client's zone", b.inviteeTimezone ? <Mono key="c">{localTime(b.startAt, b.inviteeTimezone)} · {b.inviteeTimezone}</Mono> : "not given"],
                ["Assigned to", data.staffName ?? (b.staffId ? "removed person" : "the business")],
                ["Attendance", ended ? b.attendance.replace("_", "-") : "not started"],
                ["Guest", <Mono key="g">{shortId(b.clientId)}{data.clientHasEmail ? " · email" : ""}{data.clientHasPhone ? " · phone" : ""}</Mono>],
              ]}
            />
          </Panel>
          <Panel title="Payment (host)">
            <KV
              rows={[
                ["Status", b.paymentStatus.replace(/_/g, " ")],
                ["Due", <Mono key="d">{formatMoney(b.amountDueMinor, business.currency)}</Mono>],
                ["Recorded paid", <Mono key="p">{formatMoney(b.amountPaidMinor, business.currency)}{b.giftMinor ? ` (${formatMoney(b.giftMinor, business.currency)} by gift card)` : ""}</Mono>],
              ]}
            />
            <p className="mt-2 text-[13px] text-muted">Paid to the host, recorded by hand. Not CalBuz revenue.</p>
          </Panel>
          <Panel title="Calendar and messages">
            <NotConnected what="Calendar write" why="No calendar sync exists: the client gets an .ics file with the confirmation." />
            <div className="mt-3">
              <KV
                rows={[
                  ["Email delivery", mailTransportName() === "smtp" ? <Pill key="m" tone="good">SMTP</Pill> : <Pill key="m" tone="warn">Server log only</Pill>],
                  ["WhatsApp consent", waConsent ? <Pill key="w" tone="good">yes</Pill> : <Pill key="w" tone="neutral">no</Pill>],
                ]}
              />
            </div>
            {roleCan(ctx.staff.role, "support.reply") ? (
              <div className="mt-3 border-t border-line pt-3" data-testid="whatsapp-reminder">
                <WhatsappReminderButton bookingId={b.id} code={b.code} disabledReason={reminderBlocked} />
              </div>
            ) : null}
          </Panel>
        </div>
      </div>
      <p className="mt-5 flex items-center gap-2 text-[13px] text-muted">
        <ShieldCheck size={15} aria-hidden /> Guest name, contact details, answers, notes and the manage link are hidden.
      </p>
    </>
  );
}

export default function Page(props: { params: Params; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BookingPage params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
