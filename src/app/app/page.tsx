import { hasPro, upgradeUrl } from "@/lib/access";
import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { and, count, eq } from "drizzle-orm";
import { BellRing, CalendarCheck, Check, ChevronLeft, ChevronRight, Hourglass, Plus, ReceiptText, Share2, Wallet } from "lucide-react";
import { db } from "@/db";
import { services } from "@/db/schema";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { bookingTotal } from "@/lib/booking-price";
import { formatMoney } from "@/lib/money";
import { addDaysToKey, dateKeyInZone, formatDateKey, isDateKey } from "@/lib/time";
import { getCurrentSession, openedBusiness, requireBusiness } from "@/server/auth";
import { bookingPageUrl, bookingVars, loadTemplates, messageLink } from "@/server/messages";
import { agendaBetween, bookingCounts, dayBounds, noShowCounts, pendingApprovals, teamOf } from "@/server/owner";
import { sealingConfigured } from "@/server/integrations/seal";
import { pendingClaimCount } from "@/server/payments/manual";
import { countDevices } from "@/server/push";
import { BookingCard } from "./booking-card";
import { PhoneCard } from "./phone/phone-card";

/** The dashboard layout's title template doesn't reach the page beside it, so the business's name goes in here. */
export async function generateMetadata(): Promise<Metadata> {
  const signedIn = await getCurrentSession();
  const business = signedIn && (await openedBusiness(signedIn.user.id));
  return { title: business?.dashboardBrand ? { absolute: `Today · ${business.name}` } : "Today" };
}

async function GettingStarted({ userId, businessId, hasWhatsapp, totalBookings, paidBookings }: {
  userId: string;
  businessId: string;
  hasWhatsapp: boolean;
  totalBookings: number;
  paidBookings: number | null;
}) {
  if (totalBookings >= 10) return null;
  const [[svc], devices] = await Promise.all([
    db
      .select({ n: count() })
      .from(services)
      .where(and(eq(services.businessId, businessId), eq(services.active, true))),
    countDevices(userId),
  ]);
  const steps = [
    { done: (svc?.n ?? 0) > 0, label: "Add your first service", href: "/app/services/new" },
    { done: hasWhatsapp, label: "Add your WhatsApp number", href: "/app/settings" },
    { done: true, label: "Check your hours and holidays", href: "/app/settings/hours" },
    ...(sealingConfigured() ? [{ done: devices > 0, label: "Get booking alerts on your phone", href: "/app/settings/phone" }] : []),
    { done: totalBookings > 0, label: "Get your first booking", href: null },
    ...(paidBookings === null ? [] : [{ done: paidBookings > 0, label: "Get your first paid booking", href: null }]),
  ];
  const doneCount = steps.filter((s) => s.done).length;
  return (
    <section className="card mb-6 p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">Getting started</h2>
        <span className="text-sm text-muted">
          {doneCount} of {steps.length}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-tint">
        <div className="h-full rounded-full bg-brand" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ul className="mt-4 space-y-2">
        {steps.map((s) => (
          <li key={s.label} className="flex items-center gap-2.5 text-[15px]">
            <span
              className={`inline-flex size-5 items-center justify-center rounded-full ${
                s.done ? "bg-brand text-on-brand" : "border border-line"
              }`}
            >
              {s.done ? <Check size={13} strokeWidth={3} /> : null}
            </span>
            {s.href && !s.done ? (
              <Link href={s.href} className="font-semibold text-brand">
                {s.label}
              </Link>
            ) : (
              <span className={s.done ? "text-muted line-through" : ""}>{s.label}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

async function Today({ searchParams }: { searchParams: PageProps<"/app">["searchParams"] }) {
  const { user, business } = await requireBusiness();
  const sp = await searchParams;
  const now = new Date();
  const todayKey = dateKeyInZone(now, business.timezone);
  const dateKey = typeof sp.date === "string" && isDateKey(sp.date) ? sp.date : todayKey;
  const bookedId = typeof sp.booked === "string" ? sp.booked : null;
  const isToday = dateKey === todayKey;

  const { start, end } = dayBounds(business, dateKey);
  const tomorrow = dayBounds(business, addDaysToKey(todayKey, 1));
  const [agenda, pending, counts, templates, tomorrowAgenda, claims, team] = await Promise.all([
    agendaBetween(business.id, start, end),
    pendingApprovals(business.id, now),
    bookingCounts(business.id),
    loadTemplates(business),
    agendaBetween(business.id, tomorrow.start, tomorrow.end),
    pendingClaimCount(business.id),
    teamOf(business),
  ]);
  const noShows = await noShowCounts(
    business.id,
    agenda.map((a) => a.client.id),
  );
  const toRemind = tomorrowAgenda.filter((a) => !a.booking.reminderOpenedAt).length;
  const lang = business.defaultLanguage;

  const expected = agenda.reduce(
    (sum, { booking, service }) => {
      if (booking.paymentStatus === "none") return sum;
      return sum + Math.max(0, bookingTotal(booking, service) - booking.amountPaidMinor);
    },
    0,
  );
  const shareLink = messageLink("share_page", { business: business.name, link: bookingPageUrl(business) }, null, templates, lang);
  const justBooked = bookedId ? agenda.find((a) => a.booking.id === bookedId) : null;

  return (
    <>
      <PageHeader
        title={isToday ? "Today" : formatDateKey(dateKey)}
        subtitle={
          <span className="inline-flex items-center gap-1">
            <Link href={`/app?date=${addDaysToKey(dateKey, -1)}`} className="rounded-full p-1 hover:bg-surface" aria-label="Previous day">
              <ChevronLeft size={18} />
            </Link>
            {formatDateKey(dateKey)}
            <Link href={`/app?date=${addDaysToKey(dateKey, 1)}`} className="rounded-full p-1 hover:bg-surface" aria-label="Next day">
              <ChevronRight size={18} />
            </Link>
            {!isToday ? (
              <Link href="/app" className="ml-1 text-sm font-semibold text-brand">
                Back to today
              </Link>
            ) : null}
          </span>
        }
        actions={
          <>
            <a href={shareLink} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">
              <Share2 size={16} /> Share page
            </a>
            <Link href={`/app/bookings/new?date=${dateKey}`} className="btn-primary btn-sm">
              <Plus size={16} /> Add booking
            </Link>
          </>
        }
      />

      {justBooked && justBooked.client.phone ? (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[12px] bg-success/10 p-4">
          <p className="font-semibold text-success">Booked {justBooked.client.name} for {justBooked.service.name}.</p>
          <a
            href={messageLink(
              "owner_confirm",
              bookingVars(business, justBooked.service, justBooked.booking, justBooked.client),
              justBooked.client.phone,
              templates,
              lang,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-whatsapp btn-sm"
          >
            <WhatsAppIcon size={16} /> Send confirmation on WhatsApp
          </a>
        </div>
      ) : null}

      <GettingStarted
        userId={user.id}
        businessId={business.id}
        hasWhatsapp={!!business.whatsappNumber}
        totalBookings={counts.total}
        paidBookings={hasPro(business) ? counts.paid : null}
      />
      <PhoneCard user={user.id} notifications={sealingConfigured()} />

      {claims > 0 ? (
        <Link
          href="/app/bookings?view=payments"
          className="mb-5 flex items-center justify-between gap-3 rounded-[12px] border border-accent/60 bg-accent/10 p-4 font-semibold hover:bg-accent/20"
          data-testid="claims-banner"
        >
          <span className="flex items-center gap-2">
            <ReceiptText size={18} className="text-brand" />
            {claims === 1 ? "1 client says they paid." : `${claims} clients say they paid.`} Check and confirm.
          </span>
          <ChevronRight size={18} />
        </Link>
      ) : null}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: isToday ? "Bookings today" : "Bookings this day",
            value: String(agenda.length),
            note: `${agenda.filter((a) => a.booking.attendance === "arrived").length} checked in`,
            href: null,
            icon: CalendarCheck,
          },
          {
            label: "To approve",
            value: String(pending.length),
            note: pending.length ? "Approve or decline" : "All clear",
            href: pending.length ? "/app/bookings?view=pending" : null,
            icon: Hourglass,
          },
          {
            label: "Reminders for tomorrow",
            value: String(toRemind),
            note: toRemind ? "Send on WhatsApp" : "All sent",
            href: toRemind ? "/app/reminders" : null,
            icon: BellRing,
          },
          {
            label: "Still to collect",
            value: hasPro(business) ? formatMoney(expected, business.currency) : "Pro",
            note: !hasPro(business) ? "Unlock payment tracking" : isToday ? "From today's bookings" : "From this day's bookings",
            href: hasPro(business) ? null : upgradeUrl(),
            icon: Wallet,
          },
        ].map((t) => {
          const body = (
            <>
              <span className="flex items-center justify-between text-sm font-semibold text-muted">
                {t.label}
                <t.icon size={17} className="text-brand" />
              </span>
              <span className="mt-1.5 block text-[26px] font-bold leading-none tracking-[-0.02em] text-ink tabular-nums">
                {t.value}
              </span>
              <span className={`mt-1.5 block text-xs font-semibold ${t.href ? "text-brand" : "text-muted"}`}>{t.note}</span>
            </>
          );
          return t.href ? (
            <Link key={t.label} href={t.href} className="rounded-[16px] border border-line bg-surface p-4 hover:border-brand">
              {body}
            </Link>
          ) : (
            <div key={t.label} className="rounded-[16px] border border-line bg-surface p-4">
              {body}
            </div>
          );
        })}
      </div>

      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-lg font-bold">
          {agenda.length} booking{agenda.length === 1 ? "" : "s"}
        </h2>
        <Link href={`/app/calendar?date=${dateKey}`} className="text-sm font-bold text-brand">
          Week view
        </Link>
      </div>
      {agenda.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="font-semibold">No bookings {isToday ? "today" : "on this day"} yet.</p>
          <p className="mt-1 text-muted">Share your link on WhatsApp to get the next one.</p>
          <a href={shareLink} target="_blank" rel="noopener noreferrer" className="btn-whatsapp mt-4">
            <WhatsAppIcon /> Share on WhatsApp
          </a>
        </div>
      ) : (
        <ul className="space-y-3">
          {agenda.map((item) => (
            <BookingCard
              key={item.booking.id}
              item={item}
              business={business}
              templates={templates}
              language={lang}
              noShows={noShows.get(item.client.id) ?? 0}
              showAttendance={dateKey <= todayKey}
              team={team}
              now={now}
            />
          ))}
        </ul>
      )}
    </>
  );
}

export default function TodayPage(props: PageProps<"/app">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Today searchParams={props.searchParams} />
    </Suspense>
  );
}
