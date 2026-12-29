"use client";

import { useT } from "@/components/lang";
import { msg } from "@/lib/i18n";
import { rich } from "@/lib/i18n/rich";
import { useActionState, useState } from "react";
import { ArrowLeft, BellRing, CircleCheck, Users } from "lucide-react";
import { FormError } from "@/components/form-error";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import { addDaysToKey } from "@/lib/time";
import { DAY_PARTS, type DayPart } from "@/lib/waitlist";
import { askForTime } from "./waitlist-actions";

/** "Tell me when a time opens": the days that suit a client, or one full class (`start`). */
export function WaitlistForm({
  businessSlug, serviceSlug, serviceName, member, staff, length, extras, extrasText, start, firstDay, lastDay, today, timezone, hour12, phonePlaceholder, prefill, onBack, onPick,
}: {
  businessSlug: string;
  serviceSlug: string;
  serviceName: string;
  member: { token: string; email: string } | null;
  /** The person they chose to see, if any. */
  staff: { id: string; name: string } | null;
  length: number;
  /** What they added to the service ("id:2"), and the same in words. */
  extras: string;
  extrasText: string;
  start: string | null;
  /** The day they were looking at. */
  firstDay: string | null;
  lastDay: string;
  today: string;
  timezone: string;
  hour12: boolean;
  phonePlaceholder: string;
  prefill?: { name?: string; email?: string };
  onBack: () => void;
  /** A time that's open after all. */
  onPick: (start: string) => void;
}) {
  const t = useT();
  const [state, action, pending] = useActionState(askForTime, undefined);
  const [from, setFrom] = useState(firstDay && firstDay >= today && firstDay <= lastDay ? firstDay : today);
  const [to, setTo] = useState(() => [addDaysToKey(firstDay && firstDay >= today ? firstDay : today, 6), lastDay].sort()[0]);
  const [part, setPart] = useState<DayPart>("any");
  // Shown until they change the days: then it's a new question.
  const open = state?.open && (start || state.asked === [from, to, part].join()) ? state.open : null;
  const time = (iso: string) => `${t.date(new Date(iso), timezone)}${t.comma}${t.time(new Date(iso), timezone, hour12)}`;

  if (state?.joined) {
    return (
      <div role="status" className="rounded-[12px] border border-line bg-surface p-6 text-center" data-testid="waitlist-joined">
        <CircleCheck size={36} className="mx-auto text-success" aria-hidden />
        <h2 className="mt-3 text-xl font-bold tracking-[-0.02em] skin-title">{state.joined.already ? t("You’re already on the list") : t("You’re on the waiting list")}</h2>
        <p className="mt-2 font-semibold">{serviceName}</p>
        <p className="text-[15px] text-muted">{state.joined.what}</p>
        <p className="mt-4 text-[15px]">
          {rich(t, start ? msg("We’ll email {email} as soon as a place opens. It goes to whoever books first, so be quick.") : msg("We’ll email {email} as soon as a time opens. It goes to whoever books first, so be quick."), {
            email: <span className="font-semibold wrap-anywhere">{state.joined.email}</span>,
          })}
        </p>
        <button type="button" className="btn-secondary mt-5" onClick={onBack}>{t("Back to the calendar")}</button>
      </div>
    );
  }

  const pill = (on: boolean) => `btn-sm btn ${on ? "border-2 border-brand bg-tint text-brand" : "border border-edge/70 bg-surface text-ink hover:border-brand"}`;
  return (
    <div data-booking-flow className="scroll-mt-4">
      <button type="button" className="btn-ghost btn-sm -ms-3 mb-3" onClick={onBack}>
        <ArrowLeft className="rtl:rotate-180" size={16} /> {t("Back to the calendar")}
      </button>
      <h2 className="flex items-center gap-2 text-xl font-bold tracking-[-0.02em] skin-title"><BellRing size={20} className="text-brand" aria-hidden /> {t("Join the waiting list")}</h2>
      <p className="mt-1 text-[15px] text-muted">
        {start ? t("We’ll email you if a place opens in this class.") : t("Tell us when you could come. We’ll email you when a time opens.")}
      </p>
      {start || staff || extrasText ? (
        <div className="mt-4 rounded-[12px] bg-tint p-4 text-[15px]" data-testid="waitlist-what">
          <p className="font-bold">{serviceName}</p>
          {extrasText ? <p className="mt-0.5">+ {extrasText}</p> : null}
          {start ? <p className="mt-0.5">{time(start)}</p> : null}
          {staff ? <p className="mt-0.5 flex items-center gap-2 text-muted"><Users size={16} aria-hidden /> {t("With {name}", { name: staff.name })}</p> : null}
        </div>
      ) : null}

      <form action={action} onSubmit={keepFields(action)} className="mt-5 space-y-4" data-testid="waitlist-form">
        <input type="hidden" name="business" value={businessSlug} />
        <input type="hidden" name="service" value={serviceSlug} />
        {member ? <input type="hidden" name="member" value={member.token} /> : null}
        <input type="hidden" name="staffId" value={staff?.id ?? ""} />
        <input type="hidden" name="durationMinutes" value={length} />
        <input type="hidden" name="extras" value={extras} />
        <input type="hidden" name="timezone" value={timezone} />
        <input type="hidden" name="language" value={t.lang} />
        {start ? <input type="hidden" name="start" value={start} /> : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="wait-from">{t("First day")}</label>
                <input className="field" id="wait-from" name="from" type="date" required min={today} max={lastDay} value={from}
                  onChange={(e) => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value); }} />
              </div>
              <div>
                <label className="label" htmlFor="wait-to">{t("Last day")}</label>
                <input className="field" id="wait-to" name="to" type="date" required min={from || today} max={lastDay} value={to} onChange={(e) => setTo(e.target.value)} />
              </div>
            </div>
            <p className="hint -mt-2">{t("You can book here until {date}.", { date: t.dateKey(lastDay) })}</p>
            <fieldset>
              <legend className="label">{t("Time of day")}</legend>
              <input type="hidden" name="part" value={part} />
              <div className="flex flex-wrap gap-2">
                {DAY_PARTS.map((p) => (
                  <button key={p.id} type="button" aria-pressed={part === p.id} className={pill(part === p.id)} onClick={() => setPart(p.id)}>
                    {t(p.label)}{p.hint ? <span className="font-normal opacity-75">{t(p.hint)}</span> : null}
                  </button>
                ))}
              </div>
            </fieldset>
          </>
        )}
        <div>
          <label className="label" htmlFor="wait-name">{t("Your name")}</label>
          <input className="field" id="wait-name" name="name" autoComplete="name" required maxLength={80} defaultValue={prefill?.name} />
        </div>
        <div>
          <label className="label" htmlFor="wait-email">{t("Email")}</label>
          <input className="field read-only:bg-canvas read-only:text-muted" id="wait-email" name="email" type="email" autoComplete="email" required maxLength={200} defaultValue={member?.email ?? prefill?.email} readOnly={!!member} />
          <p className="hint">{start ? t("We’ll write to you here when a place opens.") : t("We’ll write to you here when a time opens.")}</p>
        </div>
        <div>
          <label className="label" htmlFor="wait-phone">{t("Mobile number")} <span className="font-normal text-muted">{t("(optional)")}</span></label>
          <input className="field" id="wait-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder={phonePlaceholder} />
        </div>
        <FormError message={state?.error} />
        {open ? (
          <div role="status" className="rounded-[12px] border border-brand/40 bg-tint p-4" data-testid="waitlist-open">
            <p className="font-bold">{start ? t("A place just opened") : t("Good news: these times are open now")}</p>
            <p className="mt-0.5 text-sm text-muted">{start ? t("Take it to go on and book.") : t("Take one, or join the list for other times on these days.")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {open.map((s) => (
                <button key={s} type="button" className="btn-secondary btn-sm" onClick={() => onPick(s)}>{time(s)}</button>
              ))}
            </div>
            {start ? null : <input type="hidden" name="anyway" value="1" />}
          </div>
        ) : null}
        {open && start ? null : (
          <SubmitButton busy={pending} pendingText={t("Checking…")}>{open ? t("None of these work, join the list") : t("Join the waiting list")}</SubmitButton>
        )}
        <p className="text-center text-sm text-muted">{t("Nothing is booked or paid yet. You can leave the list at any time.")}</p>
      </form>
    </div>
  );
}
