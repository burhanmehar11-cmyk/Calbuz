import { and, asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { Download } from "lucide-react";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import { Sum } from "@/components/sum";
import { db } from "@/db";
import { services, staff, type Business } from "@/db/schema";
import { hasTeam } from "@/lib/access";
import { payPeriods, reportDays, termsOn, termsText } from "@/lib/commission";
import { periodDays } from "@/lib/invoices";
import { currencySymbol, formatMoney } from "@/lib/money";
import { dateKeyInZone, formatDay } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { commissionReport, ratesOf, type SavedTerms } from "@/server/commission";
import { CommissionForm, CommissionSettingsForm } from "./forms";
import { CommissionLines, SHOWN } from "./lines";

export const metadata: Metadata = { title: "Commission" };

const visits = (n: number) => `${n} visit${n === 1 ? "" : "s"}`;

async function Commission({ searchParams }: { searchParams: PageProps<"/app/commission">["searchParams"] }) {
  const { business } = await requireBusiness();
  if (!hasTeam(business)) return <PlanLock feature="Commission for your team" team />;
  const sp = await searchParams;
  await io();
  const now = new Date();
  const today = dateKeyInZone(now, business.timezone);
  const [people, own, rates] = await Promise.all([
    db.select({ id: staff.id, name: staff.name }).from(staff).where(and(eq(staff.businessId, business.id), eq(staff.active, true))).orderBy(asc(staff.sortOrder), asc(staff.name)),
    db.select({ id: services.id, name: services.name }).from(services).where(eq(services.businessId, business.id)).orderBy(asc(services.sortOrder), asc(services.name)),
    ratesOf(business.id),
  ]);
  if (!people.length && !rates.size)
    return (
      <section className="card p-6" data-testid="commission-none">
        <h2 className="text-lg font-bold">Add your team first</h2>
        <p className="mt-2 max-w-2xl text-[15px] text-muted">Then set what each person earns, and see here what every week or month comes to.</p>
        <Link href="/app/team" className="btn-primary mt-5">Go to Team</Link>
      </section>
    );
  const names = new Map(own.map((s) => [s.id, s.name]));
  return (
    <div className="space-y-6">
      {rates.size ? <Report business={business} days={reportDays(sp, today)} today={today} now={now} /> : null}
      <section className="card p-0">
        <div className="p-5">
          <h2 className="font-bold">What each person earns</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            A percentage is of the price without tax, after discounts and with extras. An amount is for each visit, and a class is one visit.
            People who do a visit together share its price equally.
          </p>
        </div>
        <ul className="divide-y divide-line border-t border-line" data-testid="commission-rates">
          {people.map((p) => <Rates key={p.id} person={p} history={rates.get(p.id) ?? []} {...{ business, names, today, now }} services={own} />)}
        </ul>
      </section>
      <section className="card p-5">
        <h2 className="mb-4 font-bold">How it’s counted</h2>
        <CommissionSettingsForm settings={business.commission} />
      </section>
    </div>
  );
}

function Rates({ person, history, business, names, services, today, now }: {
  person: { id: string; name: string };
  history: SavedTerms[];
  business: Business;
  names: Map<string, string>;
  services: { id: string; name: string }[];
  today: string;
  now: Date;
}) {
  const { currency } = business;
  const newest = history[0];
  const current = termsOn(history, today);
  // Saved a moment ago: another change is a correction of the same rate.
  const correcting = newest && now.getTime() - newest.createdAt.getTime() < 86_400_000;
  const older = history.filter((h) => h.terms !== current);
  return (
    <li className="p-5" data-testid="commission-rate">
      <p className="font-bold wrap-anywhere">{person.name}</p>
      <p className="mt-0.5 text-sm text-muted wrap-anywhere">{current ? termsText(current, names, currency) : newest ? "Nothing yet" : "No rate yet"}</p>
      {older.map((h) => (
        <p key={h.fromDay} className="mt-0.5 text-sm text-muted wrap-anywhere">
          {h.fromDay > today ? "From" : "Earlier, from"} {formatDay(h.fromDay)}: {termsText(h.terms, names, currency)}
        </p>
      ))}
      <details className="mt-1">
        <summary className="cursor-pointer text-sm font-semibold text-brand">{newest ? "Change" : "Set a rate"}</summary>
        <CommissionForm
          person={person}
          terms={newest?.terms ?? null}
          fromDay={correcting ? newest.fromDay : newest ? today : periodDays("month", today)!.from}
          services={services}
          currency={currency}
          symbol={currencySymbol(currency)}
        />
      </details>
    </li>
  );
}

async function Report({ business, days, today, now }: { business: Business; days: { from: string; to: string }; today: string; now: Date }) {
  const { people, leftOut } = await commissionReport(business, days, undefined, now);
  const { currency, timezone } = business;
  const money = (minor: number) => formatMoney(minor, currency, true);
  const total = (what: "share" | "commission") => people.reduce((sum, p) => sum + p[what], 0);
  const query = (d: { from: string; to: string }) => `?from=${d.from}&to=${d.to}`;
  const notes = [
    leftOut.noShows ? `${leftOut.noShows} no-show${leftOut.noShows === 1 ? "" : "s"}` : "",
    leftOut.owing ? `${visits(leftOut.owing)} with money still to come` : "",
    leftOut.nobody ? `${visits(leftOut.nobody)} with nobody from your team on ${leftOut.nobody === 1 ? "it" : "them"}` : "",
  ].filter(Boolean);
  return (
    <>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <div className="flex flex-wrap gap-2">
          {payPeriods(today).map((p) => {
            const open = p.from === days.from && p.to === days.to;
            return (
              <Link key={p.label} href={`/app/commission${query(p)}`} aria-current={open ? "true" : undefined} className={`btn-sm btn ${open ? "bg-ink text-canvas" : "border border-line bg-surface text-ink"}`}>{p.label}</Link>
            );
          })}
        </div>
        {/* Other days: the fields start again with them. */}
        <form key={query(days)} className="flex flex-wrap items-center gap-2" data-testid="commission-days">
          <input className="field w-auto" type="date" name="from" required defaultValue={days.from} aria-label="From" />
          <span className="text-muted">to</span>
          <input className="field w-auto" type="date" name="to" required defaultValue={days.to} aria-label="To" />
          <button className="btn-secondary btn-sm">Show</button>
        </form>
      </div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3" data-testid="commission-sums">
        <Sum label="Commission" value={money(total("commission"))} />
        <Sum label="Prices without tax" value={money(total("share"))} />
      </dl>
      <section className="card p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-4">
          <h2 className="font-bold">{formatDay(days.from)} to {formatDay(days.to)}</h2>
          <a href={`/app/commission/export${query(days)}`} className="btn-ghost btn-sm ml-auto" download><Download size={15} aria-hidden /> Every visit (CSV)</a>
        </div>
        <ul className="divide-y divide-line" data-testid="commission-people">
          {people.map((p) => {
            const row = (
              <span className="flex items-baseline gap-4">
                <span className="min-w-0 flex-1">
                  <span className="block font-bold wrap-anywhere">{p.name}</span>
                  <span className="block text-sm text-muted">{p.lines.length ? `${visits(p.lines.length)} · ${money(p.share)} without tax` : "No visits"}</span>
                </span>
                <span className="text-right">
                  <span className="block text-lg font-bold tabular-nums">{money(p.commission)}</span>
                  {p.lines.length ? <span className="block text-sm font-semibold text-brand"><span className="group-open:hidden">See visits</span><span className="hidden group-open:inline">Close</span></span> : null}
                </span>
              </span>
            );
            return (
              <li key={p.id} data-testid="commission-person">
                {p.lines.length ? (
                  <details className="group">
                    <summary className="cursor-pointer list-none px-5 py-4 hover:bg-canvas/60 [&::-webkit-details-marker]:hidden">{row}</summary>
                    <div className="px-5 pb-4">
                      <CommissionLines lines={p.lines} currency={currency} timezone={timezone} href={(day) => `/app?date=${day}`} />
                      <p className="border-t border-line pt-3 text-sm text-muted">
                        {p.lines.length > SHOWN ? `These are the newest ${SHOWN}. The file has all of them. ` : ""}
                        Someone else did a visit? Open its day and change it on the booking.
                      </p>
                    </div>
                  </details>
                ) : <div className="px-5 py-4">{row}</div>}
              </li>
            );
          })}
        </ul>
        <p className="border-t border-line p-5 text-sm text-muted" data-testid="commission-left-out">
          Counts visits that are over{days.to >= today ? ", so this can still grow" : ""}. Cancelled visits and no-shows earn nothing.
          {notes.length ? ` Not counted here: ${notes.join(", ")}.` : ""}
        </p>
      </section>
    </>
  );
}

export default function CommissionPage(props: PageProps<"/app/commission">) {
  return (
    <>
      <PageHeader title="Commission" subtitle="What each person on your team earns from their visits." />
      <Suspense fallback={<PageSkeleton />}>
        <Commission searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
