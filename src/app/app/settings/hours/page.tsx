import type { Metadata } from "next";
import { Suspense } from "react";
import { and, asc, eq, gte, isNull } from "drizzle-orm";
import { Check, Trash2 } from "lucide-react";
import { db } from "@/db";
import { dateOverrides, holidays, weeklyHours } from "@/db/schema";
import { PageSkeleton } from "@/components/page-header";
import { dateKeyInZone, formatDateKey, formatMinutes, minutesToInputValue } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { removeOverride, setHolidayState } from "../../actions";
import { HoursForm, type DayHours } from "./hours-form";
import { ClosedDateForm, SpecialHoursForm } from "./date-forms";

export const metadata: Metadata = { title: "Hours & holidays" };

async function Hours() {
  const { business } = await requireBusiness();
  const today = dateKeyInZone(new Date(), business.timezone);
  const [hours, upcoming, overrides] = await Promise.all([
    db
      .select()
      .from(weeklyHours)
      .where(and(eq(weeklyHours.businessId, business.id), isNull(weeklyHours.staffId))),
    db
      .select()
      .from(holidays)
      .where(and(eq(holidays.businessId, business.id), gte(holidays.date, today)))
      .orderBy(asc(holidays.date)),
    db
      .select()
      .from(dateOverrides)
      .where(and(eq(dateOverrides.businessId, business.id), gte(dateOverrides.date, today), isNull(dateOverrides.staffId)))
      .orderBy(asc(dateOverrides.date)),
  ]);

  const week: DayHours[] = Array.from({ length: 7 }, (_, weekday) => {
    const h = hours.find((x) => x.weekday === weekday);
    return h
      ? { open: true, start: minutesToInputValue(h.startMinute), end: minutesToInputValue(h.endMinute) }
      : { open: false, start: "10:00", end: "20:00" };
  });

  return (
    <div className="space-y-5">
      <HoursForm initial={week} />

      <section className="card p-5">
        <h2 className="font-bold">Holidays and closed days</h2>
        <p className="mt-1 text-sm text-muted">
          Your country&rsquo;s public holidays are added for you. Dates that depend on the moon, like Eid, are estimates:
          confirm or move them once the date is announced.
        </p>
        <ul className="mt-4 divide-y divide-line">
          {upcoming.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-2 py-2.5">
              <span className="w-28 shrink-0 font-semibold">{formatDateKey(h.date)}</span>
              <span className="flex-1">{h.name}</span>
              {!h.confirmed ? (
                <>
                  <span className="badge bg-accent/20 text-ink">Expected</span>
                  <form action={setHolidayState.bind(null, h.id, "confirm")}>
                    <button className="btn-ghost btn-sm">
                      <Check size={15} /> Confirm
                    </button>
                  </form>
                </>
              ) : null}
              <form action={setHolidayState.bind(null, h.id, "remove")}>
                <button className="btn-ghost btn-sm text-muted hover:text-alert" aria-label={`Remove ${h.name}`}>
                  <Trash2 size={15} />
                </button>
              </form>
            </li>
          ))}
          {upcoming.length === 0 ? <li className="py-2.5 text-muted">No upcoming closed days.</li> : null}
        </ul>
        <div className="mt-4 border-t border-line pt-4">
          <p className="label">Close another day</p>
          <ClosedDateForm />
        </div>
      </section>

      <section className="card p-5">
        <h2 className="font-bold">Special hours</h2>
        <p className="mt-1 text-sm text-muted">Different hours on a date, like Ramadan or a late night before Eid.</p>
        {overrides.length > 0 ? (
          <ul className="mt-4 divide-y divide-line">
            {overrides.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-2 py-2.5">
                <span className="w-28 shrink-0 font-semibold">{formatDateKey(o.date)}</span>
                <span className="flex-1">
                  {o.closed || o.startMinute == null || o.endMinute == null
                    ? "Closed"
                    : `${formatMinutes(o.startMinute)} – ${formatMinutes(o.endMinute)}`}
                  {o.note ? <span className="text-muted"> · {o.note}</span> : null}
                </span>
                <form action={removeOverride.bind(null, o.id)}>
                  <button className="btn-ghost btn-sm text-muted hover:text-alert" aria-label="Remove">
                    <Trash2 size={15} />
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-4">
          <SpecialHoursForm />
        </div>
      </section>
    </div>
  );
}

export default function HoursPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Hours />
    </Suspense>
  );
}
