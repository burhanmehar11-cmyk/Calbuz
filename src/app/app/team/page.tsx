import { hasTeam, staffLimit } from "@/lib/access";
import { PlanLock } from "@/components/plan-lock";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { formatPhone } from "@/lib/phone";
import { requireBusiness } from "@/server/auth";
import { setStaffActive } from "../actions";
import { Roles } from "./roles";
import { changeRotation } from "./access";
import { appUrl, clientUrl } from "@/server/messages";
import { AddStaffForm } from "./add-staff-form";
import { MemberSettings } from "./member-settings";
import { ensureStaffSlugs } from "@/server/staff-slugs";

export const metadata: Metadata = { title: "Team" };

async function Team() {
  const { business } = await requireBusiness();
  const limit = staffLimit(business);
  if (!hasTeam(business)) return <PlanLock feature="Staff and team scheduling" team />;
  await ensureStaffSlugs(business.id);
  const people = await db.query.staff.findMany({
    where: eq(staff.businessId, business.id),
    orderBy: [asc(staff.sortOrder), asc(staff.name)],
  });
  const active = people.filter((p) => p.active).length;
  return (
    <section className="card p-5">
      <h2 className="font-bold">Team · {active} of {limit} active</h2>
      <p className="mt-1 text-sm text-muted">
        Add the people clients can book. With no team members, bookings go to you. Each person can only be booked once at a
        time. Clients can pick someone or choose &ldquo;Anyone available&rdquo;.
      </p>
      <form action={changeRotation} className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-canvas p-4">
        <label className="flex flex-wrap items-center gap-2 text-sm font-bold">
          When a client picks &ldquo;Anyone available&rdquo;
          <select className="field w-auto" name="rotation" data-testid="rotation-mode" defaultValue={business.roundRobin ? business.roundRobinMode : "off"}>
            <option value="off">Least busy that day</option>
            <option value="rotate">Round robin: take turns</option>
            <option value="balanced">Round robin: even out the week</option>
          </select>
        </label>
        <button className="btn-secondary btn-sm">Save assignment</button>
        <p className="text-sm text-muted">
          Take turns rotates through the free people for each service. Even out the week gives the booking to whoever has the fewest
          bookings that week. Both start with high-priority people, and skip anyone at their daily cap.
        </p>
      </form>
      <ul className="mt-4 divide-y divide-line">
        {people.map((p) => (
          <li key={p.id} className={`flex items-start gap-3 py-3 ${p.active ? "" : "opacity-60"}`}>
            <span className="inline-flex size-9 items-center justify-center rounded-full bg-tint font-bold text-brand">
              {p.name[0]?.toUpperCase()}
            </span>
            <span className="flex-1">
              <span className="block font-semibold">{p.name}</span>
              {p.portalRole && <span className="text-xs text-muted">{p.portalRole === "desk" ? "Front desk" : "Personal schedule"} · {p.portalTokenHash?.startsWith("member:") ? "Joined" : "Invited"}</span>}
              {p.phone ? <span className="text-sm text-muted">{formatPhone(p.phone)}</span> : null}
              {p.active && (
                <MemberSettings
                  person={{ id: p.id, name: p.name, priority: p.priority, maxPerDay: p.maxPerDay, slug: p.slug }}
                  linkBase={clientUrl(business, `/${business.slug}/with/`)}
                />
              )}
            </span>
            <form action={setStaffActive.bind(null, p.id, !p.active)}>
              <button disabled={!p.active && active >= limit} className="btn-ghost btn-sm disabled:opacity-50">{p.active ? "Pause" : "Activate"}</button>
            </form>
          </li>
        ))}
        {people.length === 0 ? <li className="py-3 text-muted">Just you for now.</li> : null}
      </ul>
      <div className="mt-4 border-t border-line pt-4">
        {active >= limit ? <p>Pause a staff member to add or activate another.</p> : <AddStaffForm />}
      </div>
      {people.length ? (
        <p className="mt-4 border-t border-line pt-4 text-sm text-muted">
          Do people earn a part of what they bring in? <Link href="/app/commission" className="font-semibold text-brand">Set their commission</Link>
        </p>
      ) : null}
      {active > 0 && <Roles url={appUrl("/m/staff")} people={people.filter((p) => p.active).map(({id,name}) => ({id,name}))} />}
    </section>
  );
}

export default function TeamPage() {
  return (
    <>
      <PageHeader title="Team" subtitle="The people clients can book, and who can see the schedule." />
      <Suspense fallback={<PageSkeleton />}>
        <Team />
      </Suspense>
    </>
  );
}
