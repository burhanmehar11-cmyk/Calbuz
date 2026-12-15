import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { and, asc, eq, ne } from "drizzle-orm";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { db } from "@/db";
import { services } from "@/db/schema";
import { canOffer } from "@/lib/access";
import { dateKeyInZone, formatDate, formatTime } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { listPolls } from "@/server/polls";
import { NewPollForm } from "./new-poll-form";

export const metadata: Metadata = { title: "Meeting polls" };

const STATUS = { open: "Collecting votes", booked: "Booked", closed: "Closed" } as const;

async function Polls() {
  const { business } = await requireBusiness();
  const [list, offered] = await Promise.all([
    listPolls(business.id),
    db.query.services.findMany({
      where: and(eq(services.businessId, business.id), ne(services.kind, "package")),
      orderBy: asc(services.sortOrder),
    }),
  ]);
  const usable = offered.filter((s) => canOffer(business, s));
  const tz = business.timezone;
  return (
    <div className="space-y-5">
      <details className="card group p-5" open={list.length === 0}>
        <summary className="flex cursor-pointer list-none items-center justify-between font-bold">
          New meeting poll
          <span className="text-sm font-semibold text-brand group-open:hidden">Create</span>
        </summary>
        <div className="mt-4">
          {usable.length ? (
            <NewPollForm services={usable.map((s) => ({ id: s.id, name: s.name, minutes: s.durationMinutes }))} today={dateKeyInZone(new Date(), tz)} />
          ) : (
            <p className="text-sm text-muted">
              Add a service first; it sets the meeting’s length and place. <Link className="font-semibold text-brand" href="/app/services/new">Add a service</Link>
            </p>
          )}
        </div>
      </details>
      {list.length ? (
        <ul className="card divide-y divide-line" data-testid="poll-list">
          {list.map(({ poll, service, votes }) => (
            <li key={poll.id}>
              <Link href={`/app/polls/${poll.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-canvas">
                <span>
                  <span className="block font-semibold">{poll.title}</span>
                  <span className="text-sm text-muted">
                    {service} · {votes} {votes === 1 ? "vote" : "votes"}
                    {poll.chosenStart ? ` · ${formatDate(poll.chosenStart, tz)} ${formatTime(poll.chosenStart, tz)}` : ""}
                  </span>
                </span>
                <span className={`badge ${poll.status === "booked" ? "bg-success/10 text-success" : poll.status === "open" ? "bg-tint text-brand" : "bg-line/60 text-muted"}`}>
                  {STATUS[poll.status]}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export default function PollsPage() {
  return (
    <>
      <PageHeader title="Meeting polls" subtitle="Offer a few times, let people vote, then book the one that suits most." />
      <Suspense fallback={<PageSkeleton />}>
        <Polls />
      </Suspense>
    </>
  );
}
