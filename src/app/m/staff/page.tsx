import { Suspense } from "react";
import { CalbuzExtras } from "@/components/calbuz-extras";
import { redirect } from "next/navigation";
import { and, asc, eq, isNull, gt, lt, ne, or, sql, inArray } from "drizzle-orm";
import { db } from "@/db";
import { bookings, businesses, clients, staff, services } from "@/db/schema";
import { getCurrentUser, requireUser } from "@/server/auth";
import { sha256 } from "@/lib/password";
import { formatDate, formatTime } from "@/lib/time";

export const metadata = { title: "Staff schedules", robots: { index: false } };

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
  const [member] = await db
    .select({ person: staff, name: businesses.name, timezone: businesses.timezone })
    .from(staff)
    .innerJoin(businesses, eq(businesses.id, staff.businessId))
    .where(
      and(eq(staff.portalTokenHash, "member:" + user.id), eq(staff.active, true), and(eq(businesses.plan, "business"), isNull(businesses.suspendedAt))),
    );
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
  const { person, name, timezone } = member;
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
    <section className="card space-y-4 p-6">
      <h1 className="text-xl font-bold">{name} · Next seven days</h1>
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
