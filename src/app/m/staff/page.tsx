import { Suspense } from "react";
import type { Metadata } from "next";
import { CalbuzExtras } from "@/components/calbuz-extras";
import { OwnColours, OwnLogo } from "@/components/dashboard-brand";
import { redirect } from "next/navigation";
import { and, asc, eq, isNull, gt, lt, ne, or, sql, inArray } from "drizzle-orm";
import { db } from "@/db";
import { bookings, businesses, clients, staff, services, type Business } from "@/db/schema";
import { getCurrentUser, requireUser } from "@/server/auth";
import { sha256 } from "@/lib/password";
import { termsOn, termsText, type DatedTerms } from "@/lib/commission";
import { periodDays } from "@/lib/invoices";
import { formatMoney } from "@/lib/money";
import { dateKeyInZone, formatDate, formatTime } from "@/lib/time";
import { dashboardMetadata } from "@/server/client-metadata";
import { commissionReport, ratesOf } from "@/server/commission";
import { portalMember } from "@/server/team-portal";
import { CommissionLines, SHOWN } from "@/app/app/commission/lines";

export async function generateMetadata(): Promise<Metadata> {
  const user = await getCurrentUser();
  const own = dashboardMetadata((user && (await portalMember(user.id))?.business) ?? null);
  return { ...own, title: own.title ? { absolute: `Staff schedule · ${(await portalMember(user!.id))!.business.name}` } : "Staff schedules", robots: { index: false } };
}

async function claim(fd: FormData) {
  "use server";
  const user = await requireUser();
  const code = String(fd.get("code") ?? "").trim();
  const member = await db.transaction(async (tx) => {
    const account = "member:" + user.id;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${account}))`);
    if (await tx.query.staff.findFirst({ where: eq(staff.portalTokenHash, account) })) return null;
    const teams = tx.select({ id: businesses.id }).from(businesses).where(and(eq(businesses.plan, "business"), isNull(businesses.suspendedAt)));
    const [claimed] = await tx
      .update(staff)
      .set({ portalTokenHash: account })
      .where(and(eq(staff.portalTokenHash, sha256(code)), eq(staff.active, true), inArray(staff.businessId, teams)))
      .returning({ id: staff.id });
    return claimed;
  });
  redirect(member ? "/m/staff" : "/m/staff?invalid=1");
}

async function Agenda({ searchParams }: PageProps<"/m/staff">) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/m/staff");
  const member = await portalMember(user.id);
  if (!member)
    return (
      <form action={claim} className="card mx-auto max-w-md space-y-4 p-6">
        <h1 className="text-xl font-bold">Join a staff schedule</h1>
        <p className="text-sm text-muted">Signed in as {user.email}. Enter the one-time code from your manager.</p>
        {(await searchParams).invalid && (
          <p role="alert">That invitation is invalid, has expired or your account already has a staff schedule.</p>
        )}
        <input required className="field" name="code" aria-label="Invitation code" />
        <button className="btn-primary">Join schedule</button>
      </form>
    );
  const { person, business } = member;
  const { name, timezone } = business;
  const list = await db
    .select({ start: bookings.startAt, service: services.name, client: clients.name, host: staff.name })
    .from(bookings)
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .leftJoin(staff, eq(staff.id, bookings.staffId))
    .where(
      and(
        eq(bookings.businessId, person.businessId),
        person.portalRole === "desk"
          ? undefined
          : or(
              eq(bookings.staffId, person.id),
              sql`exists (select 1 from booking_hosts h where h.booking_id = ${bookings.id} and h.staff_id = ${person.id})`,
            ),
        ne(bookings.status, "cancelled"),
        gt(bookings.endAt, new Date()),
        lt(bookings.startAt, sql`now() + interval '7 days'`),
      ),
    )
    .orderBy(asc(bookings.startAt));
  return (
    <>
      {business.dashboardBrand ? <div className="mb-5"><OwnColours business={business} /><OwnLogo business={business} /></div> : null}
      <section className="card space-y-4 p-6">
        <h1 className="text-xl font-bold">{business.dashboardBrand ? null : `${name} · `}Next seven days</h1>
        <p className="text-sm text-muted">
          {person.name} · {timezone}
        </p>
        {!list.length && <p>No upcoming appointments.</p>}
        {list.map((v, i) => (
          <div key={i} className="border-t border-line pt-3">
            <strong>
              {formatDate(v.start, timezone)} · {formatTime(v.start, timezone)}
            </strong>
            <p>
              {v.client} · {v.service} · {v.host || "Unassigned"}
            </p>
          </div>
        ))}
      </section>
      {business.commission?.shown ? <Commission business={business} person={person} /> : null}
    </>
  );
}

/** Someone's own commission, when the business shows it. Never anyone else's. */
async function Commission({ business, person }: { business: Business; person: { id: string } }) {
  const now = new Date();
  const today = dateKeyInZone(now, business.timezone);
  const history: DatedTerms[] = (await ratesOf(business.id)).get(person.id) ?? [];
  if (!history.length) return null;
  const { currency, timezone } = business;
  const [own, ...months] = await Promise.all([
    db.select({ id: services.id, name: services.name }).from(services).where(eq(services.businessId, business.id)),
    ...(["month", "last-month"] as const).map(async (period) => (await commissionReport(business, periodDays(period, today)!, person.id, now)).people[0]),
  ]);
  const current = termsOn(history, today);
  return (
    <section className="card mt-6 p-6" data-testid="own-commission">
      <h2 className="text-lg font-bold">Your commission</h2>
      {current ? <p className="mt-1 text-sm text-muted wrap-anywhere">{termsText(current, new Map(own.map((s) => [s.id, s.name])), currency)}</p> : null}
      {months.map((m, i) => (
        <details key={i} className="group mt-4 border-t border-line pt-4">
          <summary className="flex cursor-pointer list-none items-baseline gap-4 [&::-webkit-details-marker]:hidden">
            <span className="flex-1">
              <span className="block font-bold">{i ? "Last month" : "This month so far"}</span>
              <span className="text-sm text-muted">{m?.lines.length ?? 0} visit{m?.lines.length === 1 ? "" : "s"}</span>
            </span>
            <span className="text-lg font-bold tabular-nums">{formatMoney(m?.commission ?? 0, currency, true)}</span>
          </summary>
          {m?.lines.length ? <div className="mt-3"><CommissionLines lines={m.lines} currency={currency} timezone={timezone} /></div> : null}
          {(m?.lines.length ?? 0) > SHOWN ? <p className="text-sm text-muted">These are the newest {SHOWN}.</p> : null}
        </details>
      ))}
      <p className="mt-4 border-t border-line pt-4 text-sm text-muted">
        Counts visits that are over{business.commission?.paidOnly ? " and paid for" : ""}. Cancelled visits and no-shows earn nothing. Something
        looks wrong? Ask your manager.
      </p>
    </section>
  );
}
export default function StaffPage(props: PageProps<"/m/staff">) {
  return (
    <main className="mx-auto max-w-2xl px-5 py-14" data-clarity-mask="True">
      <CalbuzExtras details />
      <Suspense>
        <Agenda {...props} />
      </Suspense>
    </main>
  );
}
