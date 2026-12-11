import type { Metadata } from "next";
import { Suspense } from "react";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { PageSkeleton } from "@/components/page-header";
import { formatPhone } from "@/lib/phone";
import { requireBusiness } from "@/server/auth";
import { setStaffActive } from "../../actions";
import { AddStaffForm } from "./add-staff-form";

export const metadata: Metadata = { title: "Team" };

async function Team() {
  const { business } = await requireBusiness();
  const people = await db.query.staff.findMany({
    where: eq(staff.businessId, business.id),
    orderBy: [asc(staff.sortOrder), asc(staff.name)],
  });
  return (
    <section className="card p-5">
      <h2 className="font-bold">Team</h2>
      <p className="mt-1 text-sm text-muted">
        Add the people clients can book. With no team members, bookings go to you. Each person can only be booked once at a
        time; clients can pick someone or choose &ldquo;Anyone available&rdquo;.
      </p>
      <ul className="mt-4 divide-y divide-line">
        {people.map((p) => (
          <li key={p.id} className={`flex items-center gap-3 py-3 ${p.active ? "" : "opacity-60"}`}>
            <span className="inline-flex size-9 items-center justify-center rounded-full bg-tint font-bold text-brand">
              {p.name[0]?.toUpperCase()}
            </span>
            <span className="flex-1">
              <span className="block font-semibold">{p.name}</span>
              {p.phone ? <span className="text-sm text-muted">{formatPhone(p.phone)}</span> : null}
            </span>
            <form action={setStaffActive.bind(null, p.id, !p.active)}>
              <button className="btn-ghost btn-sm">{p.active ? "Pause" : "Activate"}</button>
            </form>
          </li>
        ))}
        {people.length === 0 ? <li className="py-3 text-muted">Just you for now.</li> : null}
      </ul>
      <div className="mt-4 border-t border-line pt-4">
        <AddStaffForm />
      </div>
    </section>
  );
}

export default function TeamPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Team />
    </Suspense>
  );
}
