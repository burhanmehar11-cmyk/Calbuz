import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import { RefreshOnFocus } from "@/components/refresh-on-focus";
import { hasPro, hasTeam } from "@/lib/access";
import { MAX_COPIES, mayAskAgain, scopeLabel } from "@/lib/booking-copies";
import { formatDate } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { copiesFor, scopeNames } from "@/server/copies";
import { removeColleague } from "./actions";
import { AddColleagueForm, AskAgainButton, ChangeBookingsForm } from "./forms";

export const metadata: Metadata = { title: "Email copies" };

const STATUS = {
  asked: { label: "Waiting for their yes", look: "bg-accent/20 text-ink" },
  on: { label: "Getting copies", look: "bg-success/10 text-success" },
  stopped: { label: "Said no", look: "bg-line text-ink" },
};

async function Copies() {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return <PlanLock feature="Send a colleague a copy of your booking emails" />;
  await io();
  const now = new Date();
  const [list, { services, staff }] = await Promise.all([copiesFor(business.id), scopeNames(business.id)]);
  const choices = { services, people: hasTeam(business) ? staff : [] };
  return (
    <div className="space-y-6">
      <RefreshOnFocus />
      <section className="card p-5">
        <h2 className="font-bold">Send a colleague a copy</h2>
        <p className="mb-5 mt-1 max-w-2xl text-sm text-muted">
          A partner, a receptionist or a bookkeeper can get the same emails as you: new bookings, changes, cancellations and payments. They
          don’t need a CalBuz account. We ask them first, and copies start when they say yes. The emails hold your clients’ contact details and
          answers, so add only people who may see those.
        </p>
        {list.length >= MAX_COPIES ? (
          <p className="text-[15px] font-semibold">You’ve added {MAX_COPIES} people, which is the most. Remove someone to add another.</p>
        ) : (
          <AddColleagueForm {...choices} />
        )}
      </section>
      {list.length ? (
        <section className="card p-0">
          <h2 className="border-b border-line px-5 py-4 font-bold">Your colleagues</h2>
          <ul className="divide-y divide-line" data-testid="copies">
            {list.map((c) => (
              <li key={c.id} className="p-5" data-testid="copy-row">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                  <div className="min-w-56 flex-1">
                    <p className="font-bold wrap-anywhere">{c.email}</p>
                    <p className="mt-0.5 text-sm text-muted">
                      {scopeLabel(c, services, staff)}
                      {c.status === "asked" ? ` · asked on ${formatDate(c.askedAt, business.timezone)}` : c.status === "stopped" ? " · only they can start the copies again" : ""}
                    </p>
                  </div>
                  <span className={`badge ${STATUS[c.status].look}`}>{STATUS[c.status].label}</span>
                  {mayAskAgain(c, now) ? <AskAgainButton id={c.id} /> : null}
                  <form action={removeColleague.bind(null, c.id)}>
                    <ConfirmButton className="btn-ghost btn-sm text-alert" message={c.status === "on" ? `Stop sending copies to ${c.email}?` : `Take ${c.email} off the list?`}>Remove</ConfirmButton>
                  </form>
                </div>
                {c.status === "stopped" ? null : (
                  // A saved change closes this again.
                  <details className="mt-2" key={JSON.stringify([c.serviceIds, c.staffIds])}>
                    <summary className="cursor-pointer text-sm font-semibold text-brand">Change which bookings</summary>
                    <ChangeBookingsForm id={c.id} scope={{ serviceIds: c.serviceIds, staffIds: c.staffIds }} {...choices} />
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export default function CopiesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Copies />
    </Suspense>
  );
}
