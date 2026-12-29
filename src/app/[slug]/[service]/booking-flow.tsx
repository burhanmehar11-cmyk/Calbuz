"use client";

import { useT } from "@/components/lang";
import { msg } from "@/lib/i18n";
import { rich } from "@/lib/i18n/rich";
import Link from "next/link";
import { useActionState, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BellRing, CalendarDays, CirclePlus, Clock, Gift, Globe, UserPlus, Users } from "lucide-react";
import type { BookingQuestion, ContactMode, ServiceExtra, TaxSettings } from "@/db/schema";
import type { PublicDay } from "@/lib/availability";
import { weeklyStarts } from "@/lib/booking-options";
import { extraName, extrasMinutes, extrasParam, extrasPrice, extrasText, pickExtras, type Chosen } from "@/lib/extras";
import { giftSplit } from "@/lib/gift-cards";
import { forgetGift, rememberedGift } from "@/lib/gift-memory";
import { rateLabel, taxNames, taxOnTop, taxText, withTax } from "@/lib/tax";
import { addDaysToKey, dateKeyInZone, zoneLabel } from "@/lib/time";
import { openPage, thenOpenPage, trackBooking } from "@/components/booking-tags";
import { ExtrasPicker } from "@/components/extras-picker";
import { FormError } from "@/components/form-error";
import { SubmitButton } from "@/components/submit-button";
import { TimeZoneSelect } from "@/components/time-zone-select";
import { bookSlot, checkCoupon, checkGiftCard } from "./actions";
import { MonthCalendar, monthEnd, monthOf, shiftMonth } from "./month-calendar";
import { QuestionField } from "./question-field";
import { WaitlistForm } from "./waitlist-form";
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
  /** Booking through a member's personal link: their email is fixed. */
  member?: { token: string; email: string; price: number | null } | null;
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
  /** The tax on this service, in its price or on top of it. */
  tax?: TaxSettings | null;
  /** Clinic queue: offer the (unticked) WhatsApp updates opt-in. */
  whatsappUpdates?: boolean;
  service: FlowService;
  /** Lengths the client can choose (minutes, shortest first). One entry = no choice. */
  durations?: number[];
  /** What the client can add to the service, and what a link chose for them. */
  extras?: ServiceExtra[];
  initialExtras?: Chosen;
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
  /** Today in the business's time zone (YYYY-MM-DD). */
  today?: string;
  /** The last date that can be booked, in the business's time zone. */
  lastDay?: string;
  /** One of the lengths, chosen in the link. */
  initialLength?: number;
  /** Clients can ask to hear when a time opens. Full classes are listed then, with no seats left. */
  waitlist?: boolean;
  /** People have gift cards for this business: ask for a code. */
  giftCards?: boolean;
}

const PAGE_DAYS = 14;

/** After a step opens: on a phone the new one starts higher up than where the visitor was, so show its top. */
const showTop = () =>
  requestAnimationFrame(() => {
    const el = document.querySelector("[data-booking-flow]");
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" });
  });

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const hasSeats = (d: PublicDay) => d.slots.some((s) => s.seatsLeft > 0);
/** The first day with something to book, else the first with a full class. */
const firstOpen = (days: PublicDay[]) => (days.find(hasSeats) ?? days.find((d) => d.slots.length > 0))?.date ?? null;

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
  const t = useT();
  const { businessSlug, linkToken, packageToken, timezone: businessTz, currency, service, staff, contactMode } = props;
  const memberToken = props.member?.token ?? null;
  // Times show in the visitor's own zone once the browser tells us; the server renders the business zone.
  const [viewTz, setViewTz] = useState(businessTz);
  const [hour12, setHour12] = useState(t.hour12);
  const moving = props.reschedule ?? null;
  const [staffId, setStaffId] = useState<string>(moving?.staffId ?? props.initialStaffId ?? "");
  const durations = !moving && props.durations && props.durations.length > 1 ? props.durations : null;
  const [length, setLength] = useState(props.initialLength ?? service.durationMinutes);
  // load() reads the latest choice without being recreated.
  const lengthRef = useRef(length);
  const offered = !moving && props.extras ? props.extras : [];
  const [chosen, setChosen] = useState<Chosen>(props.initialExtras ?? {});
  const chosenRef = useRef(extrasParam(chosen));
  const extras = pickExtras(offered, extrasParam(chosen)) ?? [];
  /** The whole visit. A booking that moves keeps the length it has. */
  const minutes = length + extrasMinutes(extras);
  const [days, setDays] = useState<PublicDay[]>(props.initialDays);
  const [loading, setLoading] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(() => firstOpen(props.initialDays));
  const [selectedStart, setSelectedStart] = useState<string | null>(props.initialStart ?? null);
  const [month, setMonth] = useState(() =>
    monthOf(firstOpen(props.initialDays) ?? props.today ?? props.initialDays[0]?.date ?? "1970-01-01"),
  );
  const [now, setNow] = useState<Date | null>(null);
  const [showGuests, setShowGuests] = useState(false);
  const timesRef = useRef<HTMLDivElement>(null);
  // Each fresh load (new person or length) bumps this; older answers are dropped.
  const generation = useRef(0);
  const tried = useRef(new Set<string>());
  // Open the next month by itself while the first months shown have no times.
  const autoJump = useRef(true);
  const [step, setStep] = useState<"time" | "details" | "waitlist">(props.initialStart ? "details" : "time");
  /** The full class to wait for; null = any time on days they name. */
  const [waitFor, setWaitFor] = useState<string | null>(null);
  const [coupon, setCoupon] = useState("");
  const [quote, setQuote] = useState<{code:string; price:number|null}>();
  const [visits, setVisits] = useState(1);
  // A gift card: the code as typed (null = not asked for yet), and what's on the card behind it.
  const [giftCode, setGiftCode] = useState<string | null>(null);
  const [giftFound, setGiftFound] = useState<{ code: string; balance?: number; error?: string }>();
  const [checkingGift, setCheckingGift] = useState(false);
  const discount = coupon && quote?.code === coupon ? quote.price : undefined;
  const [bookState, action, booking] = useActionState(bookSlot, undefined);
  const [moveState, moveAction] = useActionState(rescheduleBooking, undefined);
  const state = moving ? moveState : bookState;

  // Booked: on to the client's own page. The business's tags hear about it here, on the page anyone may open.
  const booked = bookState?.booked;
  useEffect(() => {
    if (!booked) return;
    forgetGift(businessSlug);
    void (async () => {
      if (booked.conversion) await trackBooking(booked.conversion);
      openPage(booked.to);
    })();
  }, [booked, businessSlug]);

  const checkGift = useCallback(async (code: string) => {
    setCheckingGift(true);
    try {
      setGiftFound({ code, ...(await checkGiftCard(businessSlug, code)) });
    } catch {
      setGiftFound({ code, error: msg("We couldn’t check the card. Please try again.") });
    } finally {
      setCheckingGift(false);
    }
  }, [businessSlug]);
  // They came from their gift card's own page: its code is here already.
  useEffect(() => {
    const code = props.giftCards ? rememberedGift(businessSlug) : null;
    if (!code) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only value, read after hydration
    setGiftCode(code);
    void checkGift(code);
  }, [props.giftCards, businessSlug, checkGift]);
  // The booking didn't go through. Someone may have used the card meanwhile, so look at it again.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to a server result
    if (bookState?.error && giftCode) void checkGift(giftCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookState]);

  useEffect(() => {
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const uses24h = !new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12;
    /* eslint-disable react-hooks/set-state-in-effect -- browser-only values, read after hydration */
    if (local && props.zones.includes(local)) setViewTz(local);
    setHour12(!uses24h);
    setNow(new Date());
    /* eslint-enable react-hooks/set-state-in-effect */
    const tick = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(tick);
  }, [props.zones]);

  const load = useCallback(
    async (from: string | null, staff: string, append: boolean, count = PAGE_DAYS) => {
      const mine = append ? generation.current : ++generation.current;
      if (!append) tried.current.clear();
      setLoading(true);
      try {
        const q = new URLSearchParams(
          moving
            ? { reschedule: moving.token }
            : packageToken
              ? { pack: packageToken }
              : linkToken
                ? { link: linkToken }
                : { b: businessSlug, s: service.slug },
        );
        q.set("days", String(count));
        if (from) q.set("from", from);
        if (staff) q.set("staff", staff);
        if (memberToken && !moving) q.set("m", memberToken);
        if (lengthRef.current !== service.durationMinutes) q.set("len", String(lengthRef.current));
        if (chosenRef.current) q.set("x", chosenRef.current);
        const res = await fetch(`/api/availability?${q}`);
        if (!res.ok || mine !== generation.current) return null;
        const data = (await res.json()) as { days: PublicDay[] };
        if (mine !== generation.current) return null;
        setDays((prev) => {
          if (!append) return data.days;
          const last = prev.at(-1)?.date ?? "";
          return [...prev, ...data.days.filter((d) => d.date > last)];
        });
        if (!append) {
          const first = firstOpen(regroup(data.days, viewTz, businessTz));
          setSelectedDate(first);
          setSelectedStart(null);
          if (first) setMonth(monthOf(first));
        }
        return data.days;
      } finally {
        if (mine === generation.current) setLoading(false);
      }
    },
    [businessSlug, linkToken, packageToken, memberToken, service.slug, service.durationMinutes, viewTz, businessTz, moving],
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
  const openDates = useMemo(() => new Set(shownDays.filter(hasSeats).map((d) => d.date)), [shownDays]);
  const fullDates = useMemo(() => new Set(shownDays.filter((d) => d.slots.length > 0 && !hasSeats(d)).map((d) => d.date)), [shownDays]);
  const today = now ? dateKeyInZone(now, viewTz) : (props.today ?? days[0]?.date ?? `${month}-01`);
  // Nothing past the booking window is fetched or shown.
  const horizon = props.lastDay ?? addDaysToKey(today, 365);
  const lastDate = days.at(-1)?.date;
  // One spare day covers a visitor whose zone is ahead of the business.
  const wantUntil = [addDaysToKey(monthEnd(month), 1), horizon].sort()[0];
  const monthLoaded = !!lastDate && lastDate >= wantUntil;
  // The chosen day, kept valid when the zone or month changes.
  const monthOpen = shownDays.filter((d) => d.slots.length > 0 && monthOf(d.date) === month);
  const activeDate = monthOpen.some((d) => d.date === selectedDate) ? selectedDate : firstOpen(monthOpen);
  const day = monthOpen.find((d) => d.date === activeDate);
  const time = (iso: string) => t.time(new Date(iso), viewTz, hour12);

  // Fetch the rest of the month on show.
  useEffect(() => {
    if (loading || !lastDate || monthLoaded) return;
    const from = addDaysToKey(lastDate, 1);
    if (tried.current.has(from)) return;
    tried.current.add(from);
    void load(from, staffId, true, Math.min(31, daysBetween(from, wantUntil) + 1));
  }, [loading, lastDate, monthLoaded, wantUntil, staffId, load]);

  // A month with nothing open moves on to the next, a few times, until the visitor steps in.
  const jumps = useRef(0);
  useEffect(() => {
    if (!autoJump.current || loading || !monthLoaded || monthOpen.length > 0 || jumps.current >= 3) return;
    if (`${shiftMonth(month, 1)}-01` > horizon) return;
    jumps.current += 1;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to loaded availability
    setMonth(shiftMonth(month, 1));
  }, [loading, monthLoaded, monthOpen.length, month, horizon]);

  /** The visit got longer or shorter: look again, and keep the client's day and time if they still fit. */
  const refit = () => {
    const [keepDay, keepStart] = [activeDate, selectedStart];
    void load(days[0]?.date ?? null, staffId, false).then((fresh) => {
      if (!fresh || !keepDay) return;
      setSelectedDate(keepDay);
      setMonth(monthOf(keepDay));
      if (keepStart && fresh.some((d) => d.slots.some((s) => s.start === keepStart && s.seatsLeft > 0))) setSelectedStart(keepStart);
    });
  };
  const changeExtras = (next: Chosen) => {
    setChosen(next);
    chosenRef.current = extrasParam(next);
    if (extrasMinutes(pickExtras(offered, chosenRef.current) ?? []) !== extrasMinutes(extras)) refit();
  };

  const memberPrice = props.member?.price ?? null;
  const servicePrice = memberPrice ?? discount ?? service.priceMinor;
  /** One visit, with its extras and the tax. Codes and member prices are for the service alone. */
  const { total: visitPrice, tax } = withTax(servicePrice + extrasPrice(extras), props.tax ?? null);
  const taxAdded = taxOnTop(tax);
  const dueNow = service.depositMinor > 0 && memberPrice !== 0 ? service.depositMinor : 0;
  const giftCard = giftCode && giftFound?.code === giftCode ? giftFound : undefined;
  const gift = giftSplit(giftCard?.balance ?? 0, visitPrice, dueNow, visits);

  const policyBox = props.policy ? (
    <div className="rounded-[12px] border border-line bg-surface p-4 text-sm" data-testid="policy-note">
      <p className="font-semibold">{t("Cancellations and changes")}</p>
      <ul className="mt-1 space-y-0.5 text-muted">
        {props.policy.lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {props.policy.text ? <p className="mt-2 whitespace-pre-line text-muted" dir="auto">{props.policy.text}</p> : null}
    </div>
  ) : null;

  const person = staff.find((s) => s.id === staffId)?.name;
  const wait = (start: string | null) => {
    setWaitFor(start);
    setStep("waitlist");
    showTop();
  };

  if (step === "waitlist") {
    return (
      <WaitlistForm
        businessSlug={businessSlug}
        serviceSlug={service.slug}
        serviceName={service.name}
        member={props.member ?? null}
        staff={staff.find((s) => s.id === staffId) ?? null}
        length={length}
        extras={extrasParam(chosen)}
        extrasText={extrasText(extras)}
        start={waitFor}
        firstDay={activeDate ?? (month > monthOf(today) ? `${month}-01` : today)}
        lastDay={horizon}
        today={today}
        timezone={viewTz}
        hour12={hour12}
        phonePlaceholder={props.phonePlaceholder}
        prefill={props.prefill}
        onBack={() => setStep("time")}
        onPick={(start) => {
          const date = dateKeyInZone(new Date(start), viewTz);
          autoJump.current = false;
          setMonth(monthOf(date));
          setSelectedDate(date);
          setSelectedStart(start);
          setStep("details");
          showTop();
        }}
      />
    );
  }

  if (step === "details" && selectedStart && moving) {
    const start = new Date(selectedStart);
    const was = new Date(moving.currentStart);
    return (
      <div data-booking-flow className="scroll-mt-4">
        <button type="button" className="btn-ghost btn-sm -ms-3 mb-3" onClick={() => setStep("time")}>
          <ArrowLeft className="rtl:rotate-180" size={16} /> {t("Change time")}
        </button>
        <div className="rounded-[12px] bg-tint p-4" data-testid="move-summary">
          <p className="font-bold">{service.name}</p>
          <p className="mt-1 text-sm text-muted line-through">
            {rich(t, "{date} at {time}", { date: t.dateKey(dateKeyInZone(was, viewTz)), time: <span className="font-mono">{time(moving.currentStart)}</span> })}
          </p>
          <p className="mt-1 flex items-center gap-2 text-[15px]">
            <CalendarDays size={16} className="text-brand" />
            <span>{rich(t, "{date} at {time}", { date: t.dateKey(dateKeyInZone(start, viewTz)), time: <span className="font-mono">{time(selectedStart)}</span> })}</span>
          </p>
          <p className="mt-1 text-sm text-muted">
            <span className="font-mono">{zoneLabel(start, viewTz)}</span>
            {person ? ` · ${t("with {name}", { name: person })}` : ""}
          </p>
        </div>
        <form action={moveAction} className="mt-5 space-y-4">
          <FormError message={state?.error} />
          <input type="hidden" name="token" value={moving.token} />
          <input type="hidden" name="start" value={selectedStart} />
          <input type="hidden" name="staffId" value={staffId} />
          <div>
            <label className="label" htmlFor="reason">
              {t("Reason for the change")} <span className="font-normal text-muted">{t("(optional)")}</span>
            </label>
            <textarea className="field min-h-20" id="reason" name="reason" maxLength={500} />
          </div>
          {policyBox}
          <SubmitButton pendingText={t("Moving…")}>{t("Confirm new time")}</SubmitButton>
        </form>
      </div>
    );
  }

  if (step === "details" && selectedStart) {
    const start = new Date(selectedStart);
    const dates = weeklyStarts(start, visits, businessTz);
    return (
      <div data-booking-flow className="scroll-mt-4">
        <button type="button" className="btn-ghost btn-sm -ms-3 mb-3" onClick={() => setStep("time")}>
          <ArrowLeft className="rtl:rotate-180" size={16} /> {t("Change time")}
        </button>
        <h2 className="mb-3 text-xl font-bold tracking-[-0.02em] skin-title">{t("Enter your details")}</h2>
        <div className="rounded-[12px] bg-tint p-4" data-testid="booking-summary">
          <p className="font-bold">{service.name}</p>
          {extras.length ? <p className="mt-0.5 text-[15px] font-semibold" data-testid="summary-extras">+ {extrasText(extras)}</p> : null}
          <ul className="mt-2 space-y-1.5 text-[15px]">
            <li className="flex items-start gap-2.5">
              <CalendarDays size={17} className="mt-0.5 shrink-0 text-brand" aria-hidden />
              <span>
                <span className="font-semibold tabular-nums">
                  {time(selectedStart)} – {time(new Date(start.getTime() + minutes * 60_000).toISOString())}
                </span>
                {t.comma}{t.longDate(start, viewTz)}
              </span>
            </li>
            <li className="flex items-start gap-2.5 text-muted">
              <Globe size={17} className="mt-0.5 shrink-0" aria-hidden />
              <span>{zoneLabel(start, viewTz)}</span>
            </li>
            {person ? (
              <li className="flex items-start gap-2.5 text-muted">
                <Users size={17} className="mt-0.5 shrink-0" aria-hidden />
                <span>{t("With {name}", { name: person })}</span>
              </li>
            ) : null}
          </ul>
          {offered.length ? (
            <button type="button" className="btn-secondary btn-sm mt-3" onClick={() => { setStep("time"); showTop(); }}>
              <CirclePlus size={15} aria-hidden /> {extras.length ? t("Change extras") : t("Add extras")}
            </button>
          ) : null}
        </div>

        <form
          action={action}
          onSubmit={thenOpenPage(action)}
          className="mt-5 space-y-4"
        >
          <FormError message={state?.error} />
          {linkToken ? (
            <input type="hidden" name="link" value={linkToken} />
          ) : (
            <>
              <input type="hidden" name="business" value={businessSlug} />
              <input type="hidden" name="service" value={service.slug} />
              {memberToken ? <input type="hidden" name="member" value={memberToken} /> : null}
            </>
          )}
          <input type="hidden" name="inviteeTimezone" value={viewTz} />
          <input type="hidden" name="language" value={t.lang} />
          <input type="hidden" name="start" value={selectedStart} />
          <input type="hidden" name="staffId" value={staffId} />
          <input type="hidden" name="durationMinutes" value={length} />
          {extras.length ? <input type="hidden" name="extras" value={extrasParam(chosen)} /> : null}
          {packageToken ? (
            <>
              <input type="hidden" name="pack" value={packageToken} />
              <p className="rounded-xl bg-tint p-4 text-sm">{t("This booking will use one session from your package. No additional payment is needed.")}</p>
            </>
          ) : <>
          <div>
            <label className="label" htmlFor="name">{t("Your name")}</label>
            <input className="field" id="name" name="name" autoComplete="name" required defaultValue={props.prefill?.name} />
          </div>
          {contactMode === "email" ? (
            <>
              <EmailField required defaultValue={props.member?.email ?? props.prefill?.email} locked={!!props.member} />
              <PhoneField placeholder={props.phonePlaceholder} required={false} />
            </>
          ) : (
            <>
              <PhoneField placeholder={props.phonePlaceholder} required />
              <EmailField required={contactMode === "both" || !!props.member} defaultValue={props.member?.email ?? props.prefill?.email} locked={!!props.member} />
            </>
          )}
          </>}
          {!packageToken && props.guestsEnabled ? (
            showGuests ? (
              <div>
                <label className="label" htmlFor="guests">
                  {t("Guest emails")} <span className="font-normal text-muted">{t("(optional)")}</span>
                </label>
                <input
                  className="field"
                  id="guests"
                  name="guests"
                  type="text"
                  inputMode="email"
                  autoComplete="off"
                  autoFocus
                  placeholder="name@example.com, another@example.com"
                />
                <p className="hint">{t("Up to 10 emails, separated by commas. They get the confirmation and calendar invite.")}</p>
              </div>
            ) : (
              <button type="button" className="btn-secondary btn-sm" onClick={() => setShowGuests(true)}>
                <UserPlus size={16} aria-hidden /> {t("Add guests")}
              </button>
            )
          ) : null}
          {service.questions.map((q) => (
            <QuestionField key={q.id} question={q} />
          ))}
          {props.whatsappUpdates ? (
            <label className="flex items-start gap-3 rounded-[12px] border border-line bg-surface p-4">
              <input type="checkbox" name="whatsappOptIn" className="mt-1 size-5 accent-brand" />
              <span>
                <span className="block font-semibold">{t("Send me WhatsApp updates")}</span>
                <span className="text-sm text-muted">
                  {t("My ticket number, a heads-up when my turn is about 15 minutes away, and a follow-up reminder. Reply STOP any time.")}
                </span>
              </span>
            </label>
          ) : null}
          <div>
            <label className="label" htmlFor="notes">
              {t("Anything we should know?")} <span className="font-normal text-muted">{t("(optional)")}</span>
            </label>
            <textarea className="field min-h-20" id="notes" name="notes" maxLength={500} />
          </div>

          {props.reminder && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="reminderConsent" className="size-5 accent-brand" /> {t("Send a WhatsApp reminder for each visit. Reply STOP to opt out.")}</label>}
          {props.recurring && <label className="label">{t("Repeat weekly")}
            <select className="field" name="count" value={visits} onChange={(e) => setVisits(Number(e.target.value))}>
              {[1,2,3,4].map((n) => <option key={n} value={n}>{n === 1 ? t("Just this visit") : t.n(n, "{n} visit · weekly", "{n} visits · weekly")}</option>)}
            </select>
            {visits > 1 && <span className="hint">{t("Same time each week in {zone}. Each visit is billed separately. All dates must be available.", { zone: businessTz })}</span>}
          </label>}
          {visits > 1 && (dates ? (
            <ol className="rounded-xl bg-tint p-3 text-sm" aria-label={t("Your visit dates")}>
              {dates.map(date => (
                <li key={date.toISOString()}>{t.dateKey(dateKeyInZone(date, viewTz))} · {time(date.toISOString())} {zoneLabel(date, viewTz)}</li>
              ))}
            </ol>
          ) : <p role="alert" className="text-alert">{t("The clock changes during this series. Choose another time or fewer visits.")}</p>)}
          {props.discount && <div>
            <label className="label" htmlFor="coupon">{t("Discount code")}</label>
            <div className="flex gap-2">
              <input className="field" id="coupon" name="coupon" maxLength={30} value={coupon} onChange={(e) => setCoupon(e.target.value.trim())} />
              <button type="button" className="btn-secondary" disabled={!coupon} onClick={async () => setQuote({code: coupon, price: await checkCoupon(businessSlug,service.slug,linkToken,coupon)})}>{t("Apply")}</button>
            </div>
            {discount === null && <p role="alert" className="text-alert">{t("Invalid discount code")}</p>}
            {discount && <p role="status" className="text-success">{t("Discount applied")}</p>}
          </div>}
          {props.giftCards && visitPrice > 0 ? (giftCode === null ? (
            <button type="button" className="btn-secondary btn-sm" onClick={() => setGiftCode("")}>
              <Gift size={16} aria-hidden /> {t("Have a gift card?")}
            </button>
          ) : (
            <div data-testid="gift-field">
              <label className="label" htmlFor="gift">{t("Gift card code")}</label>
              <div className="flex gap-2">
                <input
                  className="field min-w-0 font-mono uppercase placeholder:normal-case"
                  id="gift"
                  name="gift"
                  maxLength={40}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  placeholder="ABCD-EFGH-JKMN"
                  value={giftCode}
                  onChange={(e) => setGiftCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault(); // Check the card first, don't book yet.
                    if (giftCode.trim()) void checkGift(giftCode);
                  }}
                />
                <button type="button" className="btn-secondary" disabled={!giftCode.trim() || checkingGift} onClick={() => void checkGift(giftCode)}>
                  {checkingGift ? t("Checking…") : t("Apply")}
                </button>
              </div>
              {giftCard?.error ? <p role="alert" className="mt-1.5 text-sm text-alert">{t.known(giftCard.error)}</p> : null}
              {giftCard?.balance ? (
                <p role="status" className="mt-1.5 text-sm text-success">
                  {t("The card pays {amount}.", { amount: t.money(gift.credit, currency) })}{giftCard.balance > gift.credit ? ` ${t("{amount} stays on it.", { amount: t.money(giftCard.balance - gift.credit, currency) })}` : ""}
                </p>
              ) : null}
              <input type="hidden" name="giftCredit" value={gift.credit} />
            </div>
          )) : null}
          {service.priceMinor > 0 || visitPrice > 0 ? (
            <div className="rounded-[12px] border border-line bg-surface p-4 text-[15px]">
              {extras.length || taxAdded ? (
                <ul className="mb-3 space-y-1 border-b border-line pb-3 text-muted" data-testid="price-lines">
                  {[
                    { id: "", name: service.name, amount: servicePrice },
                    ...extras.map((x) => ({ id: x.id, name: extraName(x), amount: x.priceMinor * x.quantity })),
                    ...(taxAdded ? tax!.lines.map((l) => ({ id: `tax ${l.name}`, name: `${l.name} (${rateLabel(l.rate)})`, amount: l.minor })) : []),
                  ].map((l) => (
                    <li key={l.id} className="flex justify-between gap-4"><span className="min-w-0">{l.name}</span><span className="tabular-nums">{l.amount ? t.money(l.amount, currency) : l.id.startsWith("tax ") ? t.money(0, currency) : t("Free")}</span></li>
                  ))}
                </ul>
              ) : null}
              <div className="flex justify-between">
                <span>{service.kind === "package" ? t("Package total") : visits > 1 ? t.n(visits, "Total for {n} visit", "Total for {n} visits") : extras.length || taxAdded ? t("Total") : t("Price")}</span>
                <span className="font-semibold" data-testid="price-total">
                  {visitPrice === 0 ? (memberPrice === 0 ? t("Free for members") : t("Free")) : t.money(visitPrice * visits, currency)}
                </span>
              </div>
              {tax?.included && tax.lines.some((l) => l.minor > 0) ? <p className="mt-0.5 text-end text-sm text-muted" data-testid="price-tax">{t("Includes {tax}", { tax: taxText(tax, currency, visits, t) })}</p> : null}
              {gift.credit > 0 ? (
                <>
                  <div className="mt-1 flex justify-between text-success"><span>{t("Gift card")}</span><span className="tabular-nums" data-testid="price-gift">{t.keep(`−${t.money(gift.credit, currency)}`)}</span></div>
                  <div className="mt-2 flex justify-between border-t border-line pt-2 font-semibold"><span>{t("Left to pay")}</span><span className="tabular-nums" data-testid="price-left">{gift.toPay ? t.money(gift.toPay, currency) : t("Nothing")}</span></div>
                </>
              ) : null}
              {gift.due > 0 ? (
                <p className="mt-2 text-sm text-muted">
                  {gift.credit > 0
                    ? t("{amount} of it is a deposit that’s due now.", { amount: t.money(gift.due, currency) })
                    : t(visits > 1 ? msg("A {amount} deposit is due for each visit.") : msg("A {amount} deposit is due for this booking."), { amount: t.money(dueNow, currency) })} {t("Payment details are on the next page.")}
                </p>
              ) : props.allowPayAtVisit && gift.toPay > 0 ? (
                <p className="mt-2 text-sm text-muted">{gift.credit > 0 ? t("Pay the rest at your visit.") : t("Pay at your visit.")}</p>
              ) : null}
              {gift.credit > 0 && service.requiresApproval ? <p className="mt-2 text-sm text-muted">{t("If they can’t take your booking, the money goes back on the card.")}</p> : null}
            </div>
          ) : null}

          {policyBox}
          {dates && <SubmitButton pendingText={t("Booking…")} busy={booking || !!booked}>
            {service.requiresApproval ? t("Request booking") : t("Confirm booking")}
          </SubmitButton>}
          {service.requiresApproval ? (
            <p className="text-center text-sm text-muted">{t("The business confirms each request and lets you know.")}</p>
          ) : null}
        </form>
      </div>
    );
  }

  const pill = (on: boolean) =>
    `btn-sm btn ${on ? "border-2 border-brand bg-tint text-brand" : "border border-edge/70 bg-surface text-ink hover:border-brand"}`;

  return (
    <div className="@container/flow" data-booking-flow>
      {durations ? (
        <div className="mb-5" data-testid="duration-picker">
          <p className="label flex items-center gap-1.5">
            <Clock size={16} /> {t("How long")}
          </p>
          <div className="flex flex-wrap gap-2">
            {durations.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setLength(m);
                  lengthRef.current = m;
                  refit();
                }}
                className={pill(length === m)}
                aria-pressed={length === m}
              >
                {m < 60 || m % 60 ? t("{n} min", { n: m }) : t.n(m / 60, "{n} hour", "{n} hours")}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {offered.length ? (
        <div className="mb-5" data-testid="extras-picker">
          <p className="label flex items-center gap-1.5">
            <CirclePlus size={16} /> {t("Extras")} <span className="font-normal text-muted">{t("(optional)")}</span>
          </p>
          <ExtrasPicker extras={offered} chosen={chosen} currency={currency} onChange={changeExtras} />
          {extras.length ? (
            <p className="mt-2 text-sm font-semibold" role="status" data-testid="extras-total">
              {[!visitPrice ? null : taxAdded ? t("Total {amount} with {tax}", { amount: t.money(visitPrice, currency), tax: taxNames(tax!) }) : t("Total {amount}", { amount: t.money(visitPrice, currency) }), t.duration(minutes)].filter(Boolean).join(" · ")}
            </p>
          ) : null}
        </div>
      ) : null}
      {staff.length > 1 ? (
        <div className="mb-5">
          <p className="label flex items-center gap-1.5">
            <Users size={16} /> {t("With")}
          </p>
          <div className="flex flex-wrap gap-2">
            {[{ id: "", name: t("Anyone available") }, ...staff].map((s) => (
              <button
                key={s.id || "any"}
                type="button"
                onClick={() => {
                  setStaffId(s.id);
                  void load(null, s.id, false);
                }}
                className={pill(staffId === s.id)}
                aria-pressed={staffId === s.id}
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <h2 className="mb-4 text-xl font-bold tracking-[-0.02em] skin-title">{moving ? t("Pick a new time") : t("Select a date & time")}</h2>
      {props.startsLater && (
        <Link href={`/${businessSlug}/${service.slug}`} className="btn-ghost btn-sm -ms-3 mb-2">
          <ArrowLeft className="rtl:rotate-180" size={16} /> {t("See dates from today")}
        </Link>
      )}

      <div className="grid gap-x-8 gap-y-6 @xl/flow:grid-cols-[minmax(0,1fr)_13.5rem]">
        <div>
          <MonthCalendar
            month={month}
            open={openDates}
            full={fullDates}
            selected={activeDate}
            today={today}
            canPrev={month > monthOf(today)}
            canNext={`${shiftMonth(month, 1)}-01` <= horizon}
            loading={loading}
            onMonth={(m) => {
              autoJump.current = false;
              setMonth(m);
              setSelectedStart(null);
            }}
            onSelect={(d) => {
              autoJump.current = false;
              setSelectedDate(d);
              setSelectedStart(null);
              // On a phone the times sit below the calendar: bring them into view.
              const el = timesRef.current;
              if (el && el.getBoundingClientRect().top > window.innerHeight * 0.7) {
                el.scrollIntoView({ behavior: "smooth", block: "start" });
              }
            }}
          />
          <div className="mt-6">
            <label htmlFor="viewTz" className="label">{t("Time zone")}</label>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Globe size={16} className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 text-muted" aria-hidden />
                <TimeZoneSelect
                  zones={props.zones}
                  id="viewTz"
                  value={viewTz}
                  onChange={setViewTz}
                  className="field py-2 ps-9 text-sm"
                />
              </div>
              <div className="inline-flex rounded-full border border-line bg-surface p-0.5" role="group" aria-label={t("Clock")}>
                {[true, false].map((h) => (
                  <button
                    key={String(h)}
                    type="button"
                    aria-pressed={hour12 === h}
                    onClick={() => setHour12(h)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${hour12 === h ? "bg-ink text-canvas" : "text-muted"}`}
                  >
                    {h ? t("am/pm") : "24h"}
                  </button>
                ))}
              </div>
            </div>
            {now ? (
              <p className="hint mt-1.5" data-testid="local-time">
                {rich(t, "It’s {time} there now.", { time: <span className="font-semibold tabular-nums">{time(now.toISOString())}</span> })}
              </p>
            ) : null}
          </div>
        </div>

        <div ref={timesRef} className="scroll-mt-4" data-testid="times">
          {state?.slotTaken && state.error ? <FormError message={state.error} /> : null}
          {day ? (
            <>
              <p className="mb-3 text-[15px] font-semibold">{t.weekday(day.date)}</p>
              <div className="space-y-2 @xl/flow:max-h-[27rem] @xl/flow:overflow-y-auto @xl/flow:pe-1">
                {day.slots.map((s) => {
                  const active = s.start === selectedStart;
                  const current = !!moving && new Date(s.start).getTime() === new Date(moving.currentStart).getTime();
                  const note = current ? t("Your time") : service.kind === "group" ? t("{n} left", { n: s.seatsLeft }) : null;
                  if (s.seatsLeft <= 0) {
                    return (
                      <div key={s.start} className="flex min-h-12 items-center justify-between gap-2 rounded-[12px] border border-line ps-4 pe-2 text-[15px] tabular-nums" data-testid="full-time">
                        <span className="text-muted">{time(s.start)} <span className="ms-1 text-xs font-semibold">{t("Full")}</span></span>
                        <button type="button" className="btn-ghost btn-sm text-brand" onClick={() => wait(s.start)}>
                          <BellRing size={15} aria-hidden /> {t("Tell me")}
                        </button>
                      </div>
                    );
                  }
                  const slot = (
                    <button
                      key={s.start}
                      type="button"
                      disabled={current}
                      title={current ? t("Your current time") : undefined}
                      onClick={() => setSelectedStart(s.start)}
                      aria-pressed={active}
                      className={`flex min-h-12 items-center justify-center gap-2 rounded-[12px] text-[15px] font-semibold tabular-nums transition-colors ${
                        active
                          ? "min-w-0 flex-1 bg-ink/75 text-canvas"
                          : current
                            ? "w-full border border-line text-muted"
                            : "w-full border border-brand/45 bg-surface text-brand hover:border-brand hover:ring-1 hover:ring-brand"
                      }`}
                    >
                      {time(s.start)}
                      {note ? <span className="text-xs font-normal opacity-80">{note}</span> : null}
                    </button>
                  );
                  return active ? (
                    <div key={s.start} className="flex gap-2">
                      {slot}
                      <button
                        type="button"
                        className="btn-primary min-h-12 min-w-0 flex-1 px-3"
                        onClick={() => {
                          setStep("details");
                          showTop();
                        }}
                      >
                        {t("Continue")}
                      </button>
                    </div>
                  ) : (
                    slot
                  );
                })}
              </div>
              {props.waitlist ? (
                <button type="button" className="mt-4 inline-flex items-start gap-2 text-start text-sm font-semibold text-brand underline-offset-2 hover:underline" onClick={() => wait(null)}>
                  <BellRing size={16} className="mt-0.5 shrink-0" aria-hidden /> {t("Nothing suits you? Join the waiting list")}
                </button>
              ) : null}
            </>
          ) : monthLoaded && !loading ? (
            <div className="rounded-[12px] border border-dashed border-line p-5 text-center text-[15px] text-muted">
              <p>
                {t(staff.length > 1 && staffId ? msg("No open times in {month} with this person.") : msg("No open times in {month}."), { month: t.monthName(month) })}
              </p>
              {month < monthOf(horizon) ? (
                <button
                  type="button"
                  className="btn-ghost btn-sm mt-2"
                  onClick={() => {
                    autoJump.current = false;
                    setMonth(shiftMonth(month, 1));
                  }}
                >
                  {t("View next month")} <ArrowRight className="rtl:rotate-180" size={16} aria-hidden />
                </button>
              ) : null}
              {props.waitlist ? (
                <div className="mt-4 border-t border-line pt-4">
                  <p className="mb-2">{t("We can email you when a time opens.")}</p>
                  <button type="button" className="btn-secondary btn-sm" onClick={() => wait(null)}>
                    <BellRing size={16} aria-hidden /> {t("Join the waiting list")}
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-2" aria-hidden>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-[12px] bg-line/60" />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function PhoneField({ placeholder, required }: { placeholder: string; required: boolean }) {
  const t = useT();
  return (
    <div>
      <label className="label" htmlFor="phone">
        {required ? t("WhatsApp number") : t("Mobile number")}
        {required ? null : <span className="font-normal text-muted"> {t("(optional)")}</span>}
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
      <p className="hint">{required ? t("We’ll confirm and remind you here.") : t("Outside this country? Start with + and your country code.")}</p>
    </div>
  );
}

function EmailField({ required, defaultValue, locked = false }: { required: boolean; defaultValue?: string; locked?: boolean }) {
  const t = useT();
  return (
    <div>
      <label className="label" htmlFor="email">
        {t("Email")}
        {required ? null : <span className="font-normal text-muted"> {t("(optional)")}</span>}
      </label>
      <input className="field read-only:bg-canvas read-only:text-muted" id="email" name="email" type="email" autoComplete="email" required={required} defaultValue={defaultValue} readOnly={locked} />
      <p className="hint">
        {locked ? t("Your member email. Your confirmation and calendar invite go here.") : required ? t("Your confirmation and calendar invite go here.") : t("Add it to get your confirmation and calendar invite by email too.")}
      </p>
    </div>
  );
}
