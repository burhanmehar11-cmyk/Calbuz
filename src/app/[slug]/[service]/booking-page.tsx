import { canInviteGuests } from "@/server/guest-access";
import { hasPro, planTier } from "@/lib/access";
import Link from "next/link";
import { io } from "next/cache";
import { ArrowLeft, BadgeCheck, Banknote, Clock, Link2, MapPin, Phone, Users, Video } from "lucide-react";
import { ShowMore } from "@/components/show-more";
import { resolveDesign } from "@/lib/booking-design";
import { db } from "@/db";
import { Brand, BusinessHeader } from "@/components/business-header";
import { PoweredBy } from "@/components/powered-by";
import { RatingLine } from "@/components/reviews";
import { computeAvailability, toPublicDays } from "@/lib/availability";
import { allTimeZones } from "@/lib/countries";
import type { T } from "@/lib/i18n";
import { priceLabel, taxFor } from "@/lib/tax";
import { examplePhone } from "@/lib/phone";
import { addDaysToKey, dateKeyInZone } from "@/lib/time";
import { loadAvailabilityInput, staffForService } from "@/server/availability";
import type { BookingTarget } from "@/server/public";
import { BookingFlow } from "./booking-flow";
import { policyForClients } from "@/lib/booking-policy";
import { durationChoices } from "@/lib/booking-options";
import { extrasMinutes, extrasOf, pickExtras } from "@/lib/extras";
import { memberPrice, quarterOf } from "@/lib/members";
import { takesGiftCards } from "@/server/gift-money";
import { pageLanguage } from "@/server/page-language";
import { freeUsed } from "@/server/members";
import { publicRating } from "@/server/reviews";
import { waitlistOn } from "@/server/waitlist";

/** The service header and booking flow, shared by the public service page and single-use links. */
export async function BookingPage({ target, packageToken, requestedStart, requestedStaff, requestedLength, requestedExtras, prefill, asked, own }: {
  target: BookingTarget;
  packageToken?: string;
  requestedStart?: string;
  /** Preselect this person (from a routing form or a shared link), if they offer the service. */
  requestedStaff?: string;
  /** Preselect this length in minutes, if the service offers it. */
  requestedLength?: number;
  /** Preselect these extras ("id:2,other:1"), if the service still offers them all. */
  requestedExtras?: string;
  /** Fill the client's name and email from the link. */
  prefill?: { name?: string; email?: string };
  /** The language in the link, and the one a package was booked in. */
  asked?: string;
  own?: string | null;
}) {
  const { business, service, link, member } = target;
  await io();
  const t = await pageLanguage(business, { asked, own });
  const now = new Date();
  // A shared time is a suggestion. Only preselect an exact, still-open UTC slot.
  const today = dateKeyInZone(now, business.timezone);
  const requested = requestedStart && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(requestedStart)
    ? new Date(requestedStart) : null;
  const date = requested && requested > now ? dateKeyInZone(requested, business.timezone) : today;
  const lastDay = addDaysToKey(today, service.bookingWindowDays ?? business.bookingWindowDays);
  const first = date <= lastDay ? date : today;
  const lengths = packageToken ? [service.durationMinutes] : durationChoices(service, business);
  // A preview for this quarter; the booking itself recounts when it is made.
  const used = member ? await freeUsed(db, member, service, now, business.timezone) : 0;
  const perk = member ? memberPrice(service, used) : null;
  const freeLeft = member ? Math.max(0, (service.memberFreePerQuarter ?? 0) - used) : 0;
  const [people, guestsEnabled, rating, giftCards] = await Promise.all([
    staffForService(db, business, service.id),
    packageToken ? false : canInviteGuests(db, business.id, now),
    packageToken || link ? null : publicRating(business),
    packageToken ? false : takesGiftCards(business, now),
  ]);
  const pickedStaff = requestedStaff && people.length > 1 && people.some((p) => p.id === requestedStaff) ? requestedStaff : null;
  const length = requestedLength && lengths.includes(requestedLength) ? requestedLength : service.durationMinutes;
  const extras = packageToken ? [] : extrasOf(service, business);
  const chosen = pickExtras(extras, requestedExtras) ?? [];
  const waitlist = !packageToken && !link && waitlistOn(business, service);
  const input = await loadAvailabilityInput(db, business, service, first, 14, now, pickedStaff, { durationMinutes: length + extrasMinutes(chosen) });
  const initialDays = toPublicDays(computeAvailability({ ...input, showFull: waitlist }));
  // Collective: the client meets everyone, so there's no one to pick.
  const together = !!input.collective;
  const initialStaffId = together ? null : pickedStaff;

  const selected = initialDays.find(day => day.slots.some(slot => slot.start === requestedStart && slot.seatsLeft > 0));
  const design = resolveDesign(business.bookingDesign, planTier(business));
  const where = whereLabel(service.locationKind, business.address, t);
  const tax = taxFor(business, service);
  const meta: { icon: React.ReactNode; text: React.ReactNode; testid?: string }[] = [
    {
      icon: <Clock size={18} />,
      text: t("{n} min", { n: lengths.length > 1 ? `${lengths[0]}–${lengths.at(-1)}` : service.durationMinutes }),
    },
    {
      icon: <Banknote size={18} />,
      text: packageToken
        ? t("Included in your package")
        : perk?.perk === "free"
          ? <span data-testid="member-price">{t("Free for members")}{service.priceMinor > 0 ? <s className="ms-1.5 font-normal">{t.money(service.priceMinor, business.currency)}</s> : null} · {t("{n} left in {quarter}", { n: freeLeft, quarter: quarterOf(now, business.timezone).label })}</span>
          : perk?.perk === "discount"
            ? <span data-testid="member-price">{t("{price} member price", { price: priceLabel(perk.totalMinor, business.currency, tax, t) })} <s className="ms-1 font-normal">{t.money(service.priceMinor, business.currency)}</s></span>
            : priceLabel(service.priceMinor, business.currency, tax, t),
    },
    { icon: where.icon, text: where.text },
  ];
  if (together) meta.push({ icon: <Users size={18} />, text: t("With {names}", { names: t.list(people.map((p) => p.name)) }), testid: "collective-hosts" });

  return (
    <Brand business={business} t={t} tags={!packageToken && !link && !member}>
      <div className="@container">
        <div className="mx-auto max-w-lg @3xl:grid @3xl:max-w-none @3xl:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] @3xl:card @3xl:overflow-hidden">
          {design.cover !== "none" ? (
            <div
              className="skin-cover mb-5 min-h-20! @3xl:col-span-2 @3xl:mb-0 @3xl:rounded-none!"
              data-cover={design.cover}
              aria-hidden="true"
            />
          ) : null}
          <aside className="@3xl:border-e @3xl:border-line @3xl:p-7" data-testid="service-info">
            <div className="mb-5 flex items-center justify-between gap-3 @3xl:flex-col-reverse @3xl:items-start">
              <BusinessHeader business={business} compact />
              {packageToken ? <Link className="btn-ghost btn-sm" href={`/b/${packageToken}`}>{t("My package")}</Link> : link ? null : (
                <Link href={member ? `/${business.slug}/m/${member.linkToken}` : `/${business.slug}`} className="btn-ghost btn-sm shrink-0">
                  <ArrowLeft className="rtl:rotate-180" size={16} /> {t("Services")}
                </Link>
              )}
            </div>
            {link ? (
              <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-tint px-3 py-1 text-sm font-semibold text-brand">
                <Link2 size={14} /> {link.label ? t("Private link · {label}. Works for one booking.", { label: link.label }) : t("Private link. Works for one booking.")}
              </p>
            ) : member ? (
              <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-tint px-3 py-1 text-sm font-semibold text-brand" data-testid="member-badge">
                <BadgeCheck size={14} /> {t("Member · {name}", { name: member.name })}
              </p>
            ) : null}
            <h1 className="text-2xl font-bold tracking-[-0.02em] text-balance skin-title @3xl:text-[1.65rem] @3xl:leading-tight">{service.name}</h1>
            {rating ? <p className="mt-2"><RatingLine rating={rating} href={`/${business.slug}#reviews`} /></p> : null}
            <ul className="mt-4 space-y-2.5 text-[15px]">
              {meta.map((m, i) => (
                <li key={i} className="flex items-start gap-3 font-semibold text-muted" data-testid={m.testid}>
                  <span className="mt-0.5 shrink-0 text-muted/80" aria-hidden>{m.icon}</span>
                  <span className="min-w-0">{m.text}</span>
                </li>
              ))}
            </ul>
            {service.kind === "package" && !packageToken && (
              <p className="mt-4 rounded-xl bg-tint p-4 text-sm">{t("One price for {count} sessions of {length} minutes each. Choose your first session now. Once payment is confirmed, use your private booking link to schedule the rest.", { count: service.sessionsCount ?? 1, length: service.durationMinutes })}</p>
            )}
            {service.description && !packageToken ? <ShowMore text={service.description} lines={4} className="mt-4" /> : null}
          </aside>
          <section className="mt-6 border-t border-line pt-6 @3xl:mt-0 @3xl:border-t-0 @3xl:p-7">
            {requested && !selected && (
              <p role="status" className="mb-4 rounded-xl bg-tint p-3 text-sm">{t("That time is no longer available. Please choose another opening.")}</p>
            )}
            <BookingFlow
              key={selected ? requestedStart : first}
              startsLater={first > today}
              today={today}
              lastDay={lastDay}
              guestsEnabled={guestsEnabled}
              initialStart={selected ? requestedStart : undefined}
              packageToken={packageToken}
              recurring={hasPro(business) && service.allowRecurring && !link && !packageToken && !member}
              discount={hasPro(business) && !!service.couponCode && !packageToken && !perk?.perk}
              member={member ? { token: member.linkToken, email: member.email, price: perk?.perk ? perk.totalMinor : null } : null}
              reminder={business.automaticReminders && !packageToken}
              businessSlug={business.slug}
              linkToken={link?.token ?? null}
              timezone={business.timezone}
              zones={allTimeZones()}
              currency={business.currency}
              contactMode={business.contactMode}
              phonePlaceholder={examplePhone(business.country)}
              allowPayAtVisit={business.allowPayAtVisit}
              tax={tax}
              whatsappUpdates={business.clinicQueueEnabled && service.kind === "one_on_one"}
              service={{
                slug: service.slug,
                name: service.name,
                durationMinutes: service.durationMinutes,
                priceMinor: service.priceMinor,
                depositMinor: service.depositMinor,
                kind: service.kind,
                requiresApproval: service.requiresApproval,
                questions: service.questions ?? [],
              }}
              durations={lengths}
              initialLength={length}
              extras={extras}
              initialExtras={Object.fromEntries(chosen.map((x) => [x.id, x.quantity]))}
              waitlist={waitlist}
              giftCards={giftCards}
              staff={together ? [] : people.map((p) => ({ id: p.id, name: p.name }))}
              initialStaffId={initialStaffId}
              prefill={member ? { name: member.name, email: member.email } : prefill}
              initialDays={initialDays}
              policy={policyForClients(business, t)}
            />
          </section>
        </div>
      </div>
      <PoweredBy show={!hasPro(business)} />
    </Brand>
  );
}

/** Where the meeting happens, as the client sees it before booking. Private links are never shown here. */
function whereLabel(kind: string, address: string | null, t: T): { icon: React.ReactNode; text: string } {
  switch (kind) {
    case "google_meet":
      return { icon: <Video size={18} />, text: t("{app}. The link comes with your confirmation.", { app: "Google Meet" }) };
    case "teams":
      return { icon: <Video size={18} />, text: t("{app}. The link comes with your confirmation.", { app: "Microsoft Teams" }) };
    case "zoom":
      return { icon: <Video size={18} />, text: t("{app}. The link comes with your confirmation.", { app: "Zoom" }) };
    case "phone":
      return { icon: <Phone size={18} />, text: t("Phone call") };
    case "custom":
      return { icon: <MapPin size={18} />, text: t("Details come with your confirmation.") };
    default:
      return { icon: <MapPin size={18} />, text: address ? t("In person · {address}", { address }) : t("In person") };
  }
}
