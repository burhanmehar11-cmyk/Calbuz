import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { and, asc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { members } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { CopyButton } from "@/components/copy-button";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import { requireBusiness } from "@/server/auth";
import { memberLink } from "@/server/members";
import { removeMember, setMemberActive } from "./actions";
import { AddMemberForm } from "./add-form";

export const metadata: Metadata = { title: "Members" };

async function Members({ searchParams }: { searchParams: PageProps<"/app/members">["searchParams"] }) {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return <PlanLock feature="Members with their own booking links and perks" />;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const rows = await db.query.members.findMany({
    where: and(eq(members.businessId, business.id), q ? or(ilike(members.name, like), ilike(members.email, like)) : undefined),
    orderBy: [asc(members.name)],
    limit: 200,
  });
  return (
    <div className="space-y-6">
      <section className="card p-5">
        <h2 className="font-bold">How members work</h2>
        <p className="mt-1 text-sm text-muted">
          Each member gets a personal booking link. Booking from it gives them the perks you set on each service (under Member perks): a
          members-only service, free bookings each quarter, or a discount. Turn a member off and their perks stop at once. Keep the list in
          step with your own membership system through the{" "}
          <Link href="/app/automations" className="font-semibold text-brand">Members API</Link> on Team.
        </p>
      </section>
      <section className="card p-5">
        <h2 className="mb-3 font-bold">Add a member</h2>
        <AddMemberForm />
      </section>
      <section className="card p-0">
        <form className="flex gap-2 border-b border-line p-4" action="/app/members">
          <input className="field" name="q" defaultValue={q} placeholder="Find by name or email" aria-label="Find member" />
          <button className="btn-secondary btn-sm">Search</button>
        </form>
        {rows.length === 0 ? (
          <p className="p-5 text-sm text-muted">{q ? "No members match." : "No members yet."}</p>
        ) : (
          <ul className="divide-y divide-line" data-testid="member-list">
            {rows.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 p-4" data-testid="member-row">
                <div className="min-w-48 flex-1">
                  <p className="font-semibold">{m.name} {m.active ? null : <span className="ml-1 rounded-full bg-canvas px-2 py-0.5 text-xs font-bold text-muted">Off</span>}</p>
                  <p className="text-sm text-muted">{m.email}{m.externalId ? ` · ID ${m.externalId}` : ""}</p>
                </div>
                {m.active ? <CopyButton text={memberLink(business, m)} label="Copy member link" /> : null}
                <form action={setMemberActive}>
                  <input type="hidden" name="id" value={m.id} />
                  <input type="hidden" name="active" value={m.active ? "0" : "1"} />
                  <button className="btn-ghost btn-sm">{m.active ? "Turn off" : "Turn on"}</button>
                </form>
                <form action={removeMember}>
                  <input type="hidden" name="id" value={m.id} />
                  <button className="btn-ghost btn-sm text-alert">Remove</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function MembersPage(props: PageProps<"/app/members">) {
  return (
    <>
      <PageHeader title="Members" />
      <Suspense fallback={<PageSkeleton />}>
        <Members searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
