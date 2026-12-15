import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { RefreshOnFocus } from "@/components/refresh-on-focus";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { formatPhone } from "@/lib/phone";
import {
  addDaysToKey,
  dateKeyInZone,
  formatDateKey,
  formatTime,
  isDateKey,
} from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { agendaBetween, dayBounds } from "@/server/owner";
import { markClientConfirmed } from "../actions";
import { hasPro } from "@/lib/access";
import { formatLead } from "@/lib/email-reminders";
import { EmailRemindersForm } from "./email-reminders-form";

export const metadata: Metadata = { title: "Reminders" };

async function Reminders({
  searchParams,
}: {
  searchParams: PageProps<"/app/reminders">["searchParams"];
}) {
  const { business } = await requireBusiness();
  const sp = await searchParams;
  const tz = business.timezone;
  const todayKey = dateKeyInZone(new Date(), tz);
  const tomorrowKey = addDaysToKey(todayKey, 1);
  const dateKey =
    typeof sp.date === "string" && isDateKey(sp.date) ? sp.date : tomorrowKey;
  const { start, end } = dayBounds(business, dateKey);
  const items = (await agendaBetween(business.id, start, end)).filter(
    (i) => i.booking.status === "confirmed",
  );
  const opened = items.filter((i) => i.booking.reminderOpenedAt).length;
  const reminderTimes = (hasPro(business) ? business.emailReminders : business.emailReminders.slice(0, 1)).map(
    (r) => `${formatLead(r.minutesBefore)} before`,
  );
  const emailSummary = [
    reminderTimes.length ? `Email reminders ${reminderTimes.join(" and ")}` : "Email reminders off",
    hasPro(business) && business.followUpEmail ? `follow-up ${formatLead(business.followUpEmail.minutesAfter)} after` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <RefreshOnFocus />
      <PageHeader
        title="Reminders"
        subtitle={
          <span className="inline-flex items-center gap-1">
            <Link
              href={`/app/reminders?date=${addDaysToKey(dateKey, -1)}`}
              className="rounded-full p-1 hover:bg-surface"
              aria-label="Previous day"
            >
              <ChevronLeft size={18} />
            </Link>
            For {dateKey === tomorrowKey ? "tomorrow, " : ""}
            {formatDateKey(dateKey)}
            <Link
              href={`/app/reminders?date=${addDaysToKey(dateKey, 1)}`}
              className="rounded-full p-1 hover:bg-surface"
              aria-label="Next day"
            >
              <ChevronRight size={18} />
            </Link>
          </span>
        }
      />

      <details className="card group mb-5 p-4" data-testid="email-settings">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
          <span>
            <span className="block font-bold">Automatic emails</span>
            <span className="text-sm text-muted">{emailSummary}</span>
          </span>
          <span className="text-sm font-semibold text-brand group-open:hidden">Edit</span>
        </summary>
        <div className="mt-4">
          <EmailRemindersForm reminders={business.emailReminders} followUp={business.followUpEmail} pro={hasPro(business)} />
        </div>
      </details>

      {items.length === 0 ? (
        <p className="card p-6 text-center text-muted">
          No confirmed bookings on this day.
        </p>
      ) : (
        <>
          <div className="card mb-5 p-4">
            <div className="flex items-center justify-between text-[15px]">
              <span className="font-bold">
                {opened === items.length
                  ? "All reminders opened. Nice!"
                  : `${items.length - opened} to send`}
              </span>
              <span className="text-muted">
                {opened} of {items.length} opened
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-tint">
              <div
                className="h-full rounded-full bg-brand transition-all"
                style={{ width: `${(opened / items.length) * 100}%` }}
              />
            </div>
            <p className="hint mt-3">
              Tap <b>Send</b>, press send in WhatsApp, then come back for the
              next one. Clients reply &ldquo;1&rdquo; to confirm; mark them
              confirmed here.
            </p>
          </div>
          <ul className="space-y-3">
            {items.map(({ booking, client, service, staffName }) => (
              <li
                key={booking.id}
                className="card flex flex-wrap items-center gap-3 p-4"
              >
                <div className="w-20 shrink-0 text-[17px] font-bold">
                  {formatTime(booking.startAt, tz)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{client.name}</p>
                  <p className="text-sm text-muted">
                    {service.name}
                    {staffName ? ` · ${staffName}` : ""} ·{" "}
                    {formatPhone(client.phone) || client.email}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {booking.reminderOpenedAt ? (
                      <span className="badge bg-tint text-brand">
                        Opened {formatTime(booking.reminderOpenedAt, tz)}
                      </span>
                    ) : null}
                    {booking.clientConfirmedAt ? (
                      <span className="badge bg-success/10 text-success">
                        <CheckCircle2 size={12} /> Confirmed
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="flex w-full gap-2 sm:w-auto">
                  <form
                    action={markClientConfirmed.bind(
                      null,
                      booking.id,
                      !booking.clientConfirmedAt,
                    )}
                    className="flex-1 sm:flex-none"
                  >
                    <button className="btn-secondary btn-sm w-full">
                      {booking.clientConfirmedAt
                        ? "Undo confirmed"
                        : "Mark confirmed"}
                    </button>
                  </form>
                  {client.phone ? (
                    <a
                      href={`/app/reminders/open/${booking.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`btn-sm flex-1 sm:flex-none ${booking.reminderOpenedAt ? "btn-secondary" : "btn-whatsapp"}`}
                    >
                      <WhatsAppIcon size={16} />{" "}
                      {booking.reminderOpenedAt ? "Send again" : "Send"}
                    </a>
                  ) : (
                    <span className="badge self-center bg-success/10 text-success">
                      Email reminder
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export default function RemindersPage(props: PageProps<"/app/reminders">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Reminders searchParams={props.searchParams} />
    </Suspense>
  );
}
