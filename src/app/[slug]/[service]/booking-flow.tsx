"use client";

import Link from "next/link";
import { startTransition, useActionState, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CalendarDays, Check, Clock, Globe, Users } from "lucide-react";
import type { BookingQuestion, ContactMode } from "@/db/schema";
import type { PublicDay } from "@/lib/availability";
import { weeklyStarts } from "@/lib/booking-options";
import { formatMoney } from "@/lib/money";
import { dateKeyInZone, dateKeyParts, formatDateKey, formatTime, zoneLabel } from "@/lib/time";
import { FormError } from "@/components/form-error";
import { SubmitButton } from "@/components/submit-button";
import { TimeZoneSelect } from "@/components/time-zone-select";
import { checkCoupon, bookSlot } from "./actions";
import { rescheduleBooking } from "@/app/b/[token]/actions";

export interface FlowService {
  slug: string;
  name: string;
  durationMinutes: number;
  priceMinor: number;
  depositMinor: number;
  kind: "one_on_one" | "group" | "package";
  requiresApproval: boolean;
  questions: BookingQuestion[];
}

interface Props {
  businessSlug: string;
  /** Set when booking through a single-use link. */
  linkToken: string | null;
  packageToken?: string;
  guestsEnabled?: boolean;
  recurring: boolean;
  discount: boolean;
  reminder: boolean;
  timezone: string;
  zones: string[];
  currency: string;
  contactMode: ContactMode;
  phonePlaceholder: string;
  allowPayAtVisit: boolean;
  /** Clinic queue: offer the (unticked) WhatsApp updates opt-in. */
  whatsappUpdates?: boolean;
  service: FlowService;
  /** Lengths the client can choose (minutes, shortest first). One entry = no choice. */
  durations?: number[];
  staff: { id: string; name: string }[];
  /** The person the initial times are for (a link chose them). */
  initialStaffId?: string | null;
  /** Name and email to start the form with. */
  prefill?: { name?: string; email?: string };
  initialDays: PublicDay[];
  /** The business's cancellation and change policy, shown before confirming. */
  policy?: { lines: string[]; text: string | null } | null;
  /** Moving an existing booking instead of making one. */
  reschedule?: { token: string; currentStart: string; staffId: string | null } | null;
  initialStart?: string;
  startsLater?: boolean;
}

const PAGE_DAYS = 14;

/** Regroups slots by the date they fall on in the viewer's time zone. */
function regroup(days: PublicDay[], tz: string, businessTz: string): PublicDay[] {
  if (tz === businessTz) return days;
  const byDate = new Map<string, PublicDay["slots"]>();
  for (const d of days) {
    if (!byDate.has(d.date)) byDate.set(d.date, []);
    for (const slot of d.slots) {
      const key = dateKeyInZone(new Date(slot.start), tz);
      byDate.set(key, [...(byDate.get(key) ?? []), slot]);
    }
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, slots]) => ({ date, slots: slots.sort((a, b) => a.start.localeCompare(b.start)) }));
}

export function BookingFlow(props: Props) {
  const { businessSlug, linkToken, packageToken, timezone: businessTz, currency, service, staff, contactMode } = props;
  // Times show in the visitor's own zone once the browser tells us; the server renders the business zone.
  const [viewTz, setViewTz] = useState(businessTz);
  const [hour12, setHour12] = useState(true);
  const moving = props.reschedule ?? null;
  const [staffId, setStaffId] = useState<string>(moving?.staffId ?? props.initialStaffId ?? "");
  const durations = !moving && props.durations && props.durations.length > 1 ? props.durations : null;
  const [length, setLength] = useState(service.durationMinutes);
  // load() reads the latest choice without being recreated.
  const lengthRef = useRef(length);
  const [days, setDays] = useState<PublicDay[]>(props.initialDays);
  const [loading, setLoading] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(
    () => props.initialDays.find((d) => d.slots.length > 0)?.date ?? null,
  );
  const [selectedStart, setSelectedStart] = useState<string | null>(props.initialStart ?? null);
  const [step, setStep] = useState<"time" | "details">(props.initialStart ? "details" : "time");
  const [coupon, setCoupon] = useState("");
  const [quote, setQuote] = useState<{code:string; price:number|null}>();
  const [visits, setVisits] = useState(1);
  const discount = coupon && quote?.code === coupon ? quote.price : undefined;
  const [bookState, action, booking] = useActionState(bookSlot, undefined);
  const [moveState, moveAction] = useActionState(rescheduleBooking, undefined);
  const state = moving ? moveState : bookState;

  useEffect(() => {
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const uses24h = !new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12;
    /* eslint-disable react-hooks/set-state-in-effect -- browser-only values, read after hydration */
    if (local && props.zones.includes(local)) setViewTz(local);
    setHour12(!uses24h);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [props.zones]);

  const load = useCallback(
    async (from: string | null, staff: string, append: boolean) => {
      setLoading(true);
      try {
        const q = new URLSearchParams(
          moving
            ? { reschedule: moving.token, days: String(PAGE_DAYS) }
            : packageToken
              ? { pack: packageToken, days: String(PAGE_DAYS) }
              : linkToken
                ? { link: linkToken, days: String(PAGE_DAYS) }
                : { b: businessSlug, s: service.slug, days: String(PAGE_DAYS) },
        );
        if (from) q.set("from", from);
        if (staff) q.set("staff", staff);
        if (lengthRef.current !== service.durationMinutes) q.set("len", String(lengthRef.current));
        const res = await fetch(`/api/availability?${q}`);
        if (!res.ok) return;
        const data = (await res.json()) as { days: PublicDay[] };
        setDays((prev) => (append ? [...prev, ...data.days] : data.days));
        if (!append) {
          setSelectedDate(regroup(data.days, viewTz, businessTz).find((d) => d.slots.length > 0)?.date ?? null);
          setSelectedStart(null);
        }
      } finally {
        setLoading(false);
      }
    },
    [businessSlug, linkToken, packageToken, service.slug, service.durationMinutes, viewTz, businessTz, moving],
  );

  // A slot was taken while the client typed: refresh times and go back.
  useEffect(() => {
    if (state?.slotTaken) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to a server result
      setStep("time");
      setSelectedStart(null);
      void load(days[0]?.date ?? null, staffId, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const shownDays = useMemo(() => regroup(days, viewTz, businessTz), [days, viewTz, businessTz]);
  // Keep the chosen date valid when the zone changes.
  const firstOpen = shownDays.find((d) => d.slots.length > 0)?.date ?? null;
  const activeDate = shownDays.some((d) => d.date === selectedDate && d.slots.length > 0) ? selectedDate : firstOpen;
  const day = shownDays.find((d) => d.date === activeDate);
  const anySlots = shownDays.some((d) => d.slots.length > 0);
  // "Later dates" continues from the business's last loaded day.
  const lastDate = days.at(-1)?.date;
  const time = (iso: string) => formatTime(new Date(iso), viewTz, hour12);

  const dueNow = service.depositMinor > 0 ? service.depositMinor : 0;

  const policyBox = props.policy ? (
    <div className="rounded-[12px] border border-line bg-surface p-4 text-sm" data-testid="policy-note">
      <p className="font-semibold">Cancellations and changes</p>
      <ul className="mt-1 space-y-0.5 text-muted">
        {props.policy.lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {props.policy.text ? <p className="mt-2 whitespace-pre-line text-muted">{props.policy.text}</p> : null}
    </div>
  ) : null;

  if (step === "details" && selectedStart && moving) {
    const start = new Date(selectedStart);
    const was = new Date(moving.currentStart);
    return (
      <div>
        <button type="button" className="btn-ghost btn-sm -ml-3 mb-3" onClick={() => setStep("time")}>
          <ArrowLeft size={16} /> Change time
        </button>
        <div className="rounded-[12px] bg-tint p-4" data-testid="move-summary">
          <p className="font-bold">{service.name}</p>
          <p className="mt-1 text-sm text-muted line-through">
            {formatDateKey(dateKeyInZone(was, viewTz))} at <span className="font-mono">{time(moving.currentStart)}</span>
          </p>
          <p className="mt-1 flex items-center gap-2 text-[15px]">
            <CalendarDays size={16} className="text-brand" />
            {formatDateKey(dateKeyInZone(start, viewTz))} at <span className="font-mono">{time(selectedStart)}</span>
          </p>
          <p className="mt-1 text-sm text-muted">
            <span className="font-mono">{zoneLabel(start, viewTz)}</span>
            {staffId ? ` · with ${staff.find((s) => s.id === staffId)?.name}` : ""}
          </p>
        </div>
        <form action={moveAction} className="mt-5 space-y-4">
          <FormError message={state?.error} />
          <input type="hidden" name="token" value={moving.token} />
          <input type="hidden" name="start" value={selectedStart} />
          <input type="hidden" name="staffId" value={staffId} />
          <div>
            <label className="label" htmlFor="reason">
              Reason for the change <span className="font-normal text-muted">(optional)</span>
            </label>
            <textarea className="field min-h-20" id="reason" name="reason" maxLength={500} />
          </div>
          {policyBox}
          <SubmitButton pendingText="Moving…">Confirm new time</SubmitButton>
        </form>
      </div>
    );
  }

  if (step === "details" && selectedStart) {
    const start = new Date(selectedStart);
    const dates = weeklyStarts(start, visits, businessTz);
    return (
      <div>
        <button type="button" className="btn-ghost btn-sm -ml-3 mb-3" onClick={() => setStep("time")}>
          <ArrowLeft size={16} /> Change time
        </button>
        <div className="rounded-[12px] bg-tint p-4">
          <p className="font-bold">{service.name}</p>
          <p className="mt-1 flex items-center gap-2 text-[15px]">
            <CalendarDays size={16} className="text-brand" />
            {formatDateKey(dateKeyInZone(start, viewTz))} at <span className="font-mono">{time(selectedStart)}</span>
          </p>
          <p className="mt-1 text-sm text-muted">
            <span className="font-mono">{zoneLabel(start, viewTz)}</span>
            {durations ? ` · ${length} min` : ""}
            {staffId ? ` · with ${staff.find((s) => s.id === staffId)?.name}` : ""}
          </p>
        </div>

        <form
          // Submit without React's automatic reset, so an error keeps what the client typed.
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            startTransition(() => action(fd));
          }}
          className="mt-5 space-y-4"
        >
          <FormError message={state?.error} />
          {linkToken ? (
            <input type="hidden" name="link" value={linkToken} />
          ) : (
            <>
              <input type="hidden" name="business" value={businessSlug} />
              <input type="hidden" name="service" value={service.slug} />
            </>
          )}
          <input type="hidden" name="inviteeTimezone" value={viewTz} />
          <input type="hidden" name="start" value={selectedStart} />
          <input type="hidden" name="staffId" value={staffId} />
          <input type="hidden" name="durationMinutes" value={length} />
          {packageToken ? (
            <>
              <input type="hidden" name="pack" value={packageToken} />
              <p className="rounded-xl bg-tint p-4 text-sm">This booking will use one session from your package. No additional payment is needed.</p>
            </>
          ) : <>
          <div>
            <label className="label" htmlFor="name">Your name</label>
            <input className="field" id="name" name="name" autoComplete="name" required defaultValue={props.prefill?.name} />
          </div>
          {contactMode === "email" ? (
            <>
              <EmailField required defaultValue={props.prefill?.email} />
              <PhoneField placeholder={props.phonePlaceholder} required={false} />
            </>
          ) : (
            <>
              <PhoneField placeholder={props.phonePlaceholder} required />
              <EmailField required={contactMode === "both"} defaultValue={props.prefill?.email} />
            </>
          )}
          </>}
          {service.questions.map((q) => (
            <QuestionField key={q.id} question={q} />
          ))}
          {props.whatsappUpdates ? (
            <label className="flex items-start gap-3 rounded-[12px] border border-line bg-surface p-4">
              <input type="checkbox" name="whatsappOptIn" className="mt-1 size-5 accent-brand" />
              <span>
                <span className="block font-semibold">Send me WhatsApp updates</span>
                <span className="text-sm text-muted">
                  My ticket number, a heads-up when my turn is about 15 minutes away, and a follow-up reminder. Reply
                  STOP any time.
                </span>
              </span>
            </label>
          ) : null}
          <div>
            <label className="label" htmlFor="notes">
              Anything we should know? <span className="font-normal text-muted">(optional)</span>
            </label>
            <textarea className="field min-h-20" id="notes" name="notes" maxLength={500} />
          </div>

          {props.reminder && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="reminderConsent" className="size-5 accent-brand" /> Send a WhatsApp reminder for each visit. Reply STOP to opt out.</label>}
          {props.recurring && <label className="label">Repeat weekly
            <select className="field" name="count" value={visits} onChange={(e) => setVisits(Number(e.target.value))}>
              {[1,2,3,4].map((n) => <option key={n} value={n}>{n === 1 ? "Just this visit" : `${n} visits · weekly`}</option>)}
            </select>
            {visits > 1 && <span className="hint">Same time each week in {businessTz}. Each visit is billed separately. All dates must be available.</span>}
          </label>}
          {visits > 1 && (dates ? (
            <ol className="rounded-xl bg-tint p-3 text-sm" aria-label="Your visit dates">
              {dates.map(date => (
                <li key={date.toISOString()}>{formatDateKey(dateKeyInZone(date, viewTz))} · {time(date.toISOString())} {zoneLabel(date, viewTz)}</li>
              ))}
            </ol>
          ) : <p role="alert" className="text-alert">The clock changes during this series. Choose another time or fewer visits.</p>)}
          {props.discount && <div>
            <label className="label" htmlFor="coupon">Discount code</label>
            <div className="flex gap-2">
              <input className="field" id="coupon" name="coupon" maxLength={30} value={coupon} onChange={(e) => setCoupon(e.target.value.trim())} />
              <button type="button" className="btn-secondary" disabled={!coupon} onClick={async () => setQuote({code: coupon, price: await checkCoupon(businessSlug,service.slug,linkToken,coupon)})}>Apply</button>
            </div>
            {discount === null && <p role="alert" className="text-alert">Invalid discount code</p>}
            {discount && <p role="status" className="text-success">Discount applied</p>}
          </div>}
          {service.priceMinor > 0 ? (
            <div className="rounded-[12px] border border-line bg-surface p-4 text-[15px]">
              <div className="flex justify-between">
                <span>{service.kind === "package" ? "Package total" : visits > 1 ? `Total for ${visits} visits` : "Price"}</span>
                <span className="font-semibold">{formatMoney((discount ?? service.priceMinor) * visits, currency)}</span>
              </div>
              {dueNow > 0 ? (
                <p className="mt-2 text-sm text-muted">
                  A {formatMoney(dueNow, currency)} deposit is due {visits > 1 ? "for each visit" : "for this booking"}. Payment details are on the next page.
                </p>
              ) : props.allowPayAtVisit ? (
                <p className="mt-2 text-sm text-muted">Pay at your visit.</p>
              ) : null}
            </div>
          ) : null}

          {policyBox}
          {!packageToken && props.guestsEnabled ? (
            <div>
              <label className="label" htmlFor="guests">
                Invite guests <span className="font-normal text-muted">(optional)</span>
              </label>
              <input
                className="field"
                id="guests"
                name="guests"
                type="text"
                inputMode="email"
                autoComplete="off"
                placeholder="name@example.com, another@example.com"
              />
              <p className="hint">Up to 10 emails, separated by commas. They get the confirmation and calendar invite.</p>
            </div>
          ) : null}
          {dates && <SubmitButton pendingText="Booking…" busy={booking}>
            {service.requiresApproval ? "Request booking" : "Confirm booking"}
          </SubmitButton>}
          {service.requiresApproval ? (
            <p className="text-center text-sm text-muted">The business confirms each request and lets you know.</p>
          ) : null}
        </form>
      </div>
    );
  }

  return (
    <div>
      {durations ? (
        <div className="mb-5" data-testid="duration-picker">
          <p className="label flex items-center gap-1.5">
            <Clock size={16} /> How long
          </p>
          <div className="flex flex-wrap gap-2">
            {durations.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setLength(m);
                  lengthRef.current = m;
                  // Keep the client's day; it falls back to the first open one if the new length doesn't fit.
                  const keep = activeDate;
                  void load(days[0]?.date ?? null, staffId, false).then(() => keep && setSelectedDate(keep));
                }}
                className={`btn-sm btn ${length === m ? "border-2 border-brand bg-tint text-brand" : "border border-edge/70 bg-surface text-ink hover:border-brand"}`}
                aria-pressed={length === m}
              >
                {m < 60 || m % 60 ? `${m} min` : `${m / 60} hour${m === 60 ? "" : "s"}`}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {staff.length > 1 ? (
        <div className="mb-5">
          <p className="label flex items-center gap-1.5">
            <Users size={16} /> With
          </p>
          <div className="flex flex-wrap gap-2">
            {[{ id: "", name: "Anyone available" }, ...staff].map((s) => (
              <button
                key={s.id || "any"}
                type="button"
                onClick={() => {
                  setStaffId(s.id);
                  void load(null, s.id, false);
                }}
                className={`btn-sm btn ${staffId === s.id ? "border-2 border-brand bg-tint text-brand" : "border border-edge/70 bg-surface text-ink hover:border-brand"}`}
                aria-pressed={staffId === s.id}
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <h2 className="mb-3 text-2xl font-bold tracking-[-0.03em]">{moving ? "Pick a new time." : "Pick a time."}</h2>
      {props.startsLater && (
        <Link href={`/${businessSlug}/${service.slug}`} className="btn-ghost btn-sm -ml-3 mb-2">
          <ArrowLeft size={16} /> See dates from today
        </Link>
      )}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pt-1 pb-2" role="listbox" aria-label="Dates">
        {shownDays.map((d) => {
          const parts = dateKeyParts(d.date);
          const open = d.slots.length > 0;
          const active = d.date === activeDate;
          return (
            <button
              key={d.date}
              type="button"
              role="option"
              aria-selected={active}
              disabled={!open}
              onClick={() => {
                setSelectedDate(d.date);
                setSelectedStart(null);
              }}
              className={`flex w-16 shrink-0 flex-col items-center rounded-[12px] border py-2.5 transition-colors ${
                active
                  ? "border-brand bg-brand text-on-brand"
                  : open
                    ? "border-line bg-canvas hover:border-brand"
                    : "border-transparent bg-transparent text-muted/50"
              }`}
            >
              <span className="text-xs">{parts.weekday}</span>
              <span className="text-xl font-bold leading-tight">{parts.day}</span>
              <span className="text-xs">{parts.month}</span>
            </button>
          );
        })}
        {lastDate ? (
          <button
            type="button"
            className="flex w-20 shrink-0 items-center justify-center rounded-[12px] border border-dashed border-line text-sm font-semibold text-brand"
            disabled={loading}
            onClick={() => {
              const [y, m, dd] = lastDate.split("-").map(Number);
              const next = new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10);
              void load(next, staffId, true);
            }}
          >
            {loading ? "…" : "Later dates"}
          </button>
        ) : null}
      </div>

      <div className="mt-5">
        {state?.slotTaken && state.error ? <FormError message={state.error} /> : null}
        {!anySlots && !loading ? (
          <p className="card p-5 text-muted">
            No open times in these dates. Try later dates{staff.length > 1 ? " or someone else" : ""}.
          </p>
        ) : day ? (
          <>
            <p className="label flex items-center gap-1.5">
              <Clock size={16} aria-hidden /> {formatDateKey(day.date)}
            </p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {day.slots.map((s) => {
                const active = s.start === selectedStart;
                const current = !!moving && new Date(s.start).getTime() === new Date(moving.currentStart).getTime();
                return (
                  <button
                    key={s.start}
                    type="button"
                    disabled={current}
                    title={current ? "Your current time" : undefined}
                    onClick={() => setSelectedStart(s.start)}
                    aria-pressed={active}
                    className={`min-h-11 rounded-[12px] font-mono text-[15px] transition-colors ${
                      active
                        ? "border-2 border-brand bg-tint text-brand"
                        : "border border-edge/70 bg-surface text-ink hover:border-brand"
                    }`}
                  >
                    {active ? <Check size={15} strokeWidth={2.5} className="-mt-0.5 mr-1.5 inline" aria-hidden /> : null}
                    {time(s.start)}
                    {current ? (
                      <span className="block font-sans text-[11px] text-muted">Your time</span>
                    ) : service.kind === "group" ? (
                      <span className="block font-sans text-[11px] text-muted">
                        {s.seatsLeft} left
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <Globe size={16} className="text-muted" aria-hidden />
          <label htmlFor="viewTz" className="text-muted">Time zone</label>
          <TimeZoneSelect
            zones={props.zones}
            id="viewTz"
            value={viewTz}
            onChange={setViewTz}
            className="field w-auto max-w-56 py-1.5 font-mono text-sm"
          />
          <div className="ml-auto inline-flex rounded-full border border-line bg-surface p-0.5" role="group" aria-label="Clock">
            {[true, false].map((h) => (
              <button
                key={String(h)}
                type="button"
                aria-pressed={hour12 === h}
                onClick={() => setHour12(h)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${hour12 === h ? "bg-ink text-canvas" : "text-muted"}`}
              >
                {h ? "am/pm" : "24h"}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="sticky bottom-0 -mx-4 mt-6 bg-canvas/95 px-4 py-3 backdrop-blur">
        <button
          type="button"
          className="btn-primary w-full"
          disabled={!selectedStart}
          onClick={() => setStep("details")}
        >
          Continue <ArrowRight size={18} aria-hidden />
        </button>
      </div>
    </div>
  );
}

function PhoneField({ placeholder, required }: { placeholder: string; required: boolean }) {
  return (
    <div>
      <label className="label" htmlFor="phone">
        {required ? "WhatsApp number" : "Mobile number"}
        {required ? null : <span className="font-normal text-muted"> (optional)</span>}
      </label>
      <input
        className="field"
        id="phone"
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder={placeholder}
        required={required}
      />
      <p className="hint">{required ? "We\u2019ll confirm and remind you here." : "Outside this country? Start with + and your country code."}</p>
    </div>
  );
}

function EmailField({ required, defaultValue }: { required: boolean; defaultValue?: string }) {
  return (
    <div>
      <label className="label" htmlFor="email">
        Email
        {required ? null : <span className="font-normal text-muted"> (optional)</span>}
      </label>
      <input className="field" id="email" name="email" type="email" autoComplete="email" required={required} defaultValue={defaultValue} />
      <p className="hint">
        {required ? "Your confirmation and calendar invite go here." : "Add it to get your confirmation and calendar invite by email too."}
      </p>
    </div>
  );
}

function QuestionField({ question: q }: { question: BookingQuestion }) {
  const id = `q_${q.id}`;
  const label = (
    <label className="label" htmlFor={id}>
      {q.label}
      {q.required ? null : <span className="font-normal text-muted"> (optional)</span>}
    </label>
  );
  if (q.type === "select") {
    return (
      <div>
        {label}
        <select className="field" id={id} name={id} required={q.required} defaultValue="">
          <option value="" disabled={q.required}>
            Choose…
          </option>
          {(q.options ?? []).map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
      </div>
    );
  }
  return (
    <div>
      {label}
      {q.type === "textarea" ? (
        <textarea className="field min-h-20" id={id} name={id} required={q.required} maxLength={1000} />
      ) : (
        <input className="field" id={id} name={id} required={q.required} maxLength={300} />
      )}
    </div>
  );
}
