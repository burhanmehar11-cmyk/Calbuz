import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CheckCircle2, ChevronLeft } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { dateKeyInZone, formatDate, formatLongDate, formatTime } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { clientUrl } from "@/server/messages";
import { bestOptionId, getOwnedPoll, tally } from "@/server/polls";
import { closePollAction } from "../actions";
import { BookTimeButton } from "./book-button";

export const metadata: Metadata = { title: "Meeting poll" };

async function Poll({ params, searchParams }: PageProps<"/app/polls/[id]">) {
  const { id } = await params;
  const { new: isNew } = await searchParams;
  const { business } = await requireBusiness();
  const data = await getOwnedPoll(business.id, id);
  if (!data) notFound();
  const { poll, service, votes } = data;
  const tz = business.timezone;
  const link = clientUrl(business, `/p/${poll.token}`);
  const rows = tally(data);
  const best = bestOptionId(data);
  const open = poll.status === "open";
  const booked = votes.filter((v) => v.bookingId).length;
  return (
    <>
      <PageHeader
        title={poll.title}
        subtitle={
          <span>
            <Link href="/app/polls" className="inline-flex items-center gap-1 font-semibold text-brand">
              <ChevronLeft size={16} /> Polls
            </Link>{" "}
            · {service.name}, {service.durationMinutes} min · {votes.length} {votes.length === 1 ? "vote" : "votes"}
          </span>
        }
      />
      <div className="space-y-5">
        {poll.status === "booked" && poll.chosenStart ? (
          <p role="status" data-testid="poll-booked" className="flex items-center gap-2 rounded-[12px] border border-success/40 bg-success/10 p-3 text-sm font-semibold">
            <CheckCircle2 size={18} className="text-success" /> Booked for {formatLongDate(poll.chosenStart, tz)} at {formatTime(poll.chosenStart, tz)}.{" "}
            {booked} {booked === 1 ? "booking" : "bookings"} made, with confirmation emails; see them in{" "}
            <Link className="text-brand" href={`/app?date=${dateKeyInZone(poll.chosenStart, tz)}`}>
              your day
            </Link>
            .
          </p>
        ) : null}
        {open ? (
          <section className="card space-y-3 p-5" data-testid="poll-share">
            <h2 className="font-bold">{isNew ? "Poll created. Share this link" : "Share this link"}</h2>
            <p className="text-sm text-muted">Anyone with the link can vote with their name and email. Voting again with the same email updates their answers.</p>
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
              <code className="break-all text-sm" data-testid="poll-link">
                {link}
              </code>
              <CopyButton text={link} className="btn-secondary btn-sm ml-auto" />
            </div>
          </section>
        ) : null}

        <section className="card p-5">
          <h2 className="mb-3 font-bold">Results</h2>
          <ul className="divide-y divide-line" data-testid="poll-results">
            {rows.map(({ option, yes, maybe }) => {
              const label = `${formatDate(option.startAt, tz)} ${formatTime(option.startAt, tz)}`;
              const chosen = poll.chosenStart?.getTime() === option.startAt.getTime();
              return (
                <li key={option.id} className={`flex flex-wrap items-start justify-between gap-3 py-3 ${chosen ? "rounded-lg bg-success/5 px-2" : ""}`} data-testid="poll-option">
                  <div>
                    <p className="font-semibold">
                      {label}
                      {best === option.id && open ? <span className="badge ml-2 bg-tint text-brand">Most votes</span> : null}
                      {chosen ? <span className="badge ml-2 bg-success/10 text-success">Booked</span> : null}
                    </p>
                    <p className="text-sm text-muted" data-testid="poll-counts">
                      {yes.length} yes · {maybe.length} if needed
                    </p>
                    {yes.length || maybe.length ? (
                      <p className="text-sm">
                        {[...yes.map((v) => v.name), ...maybe.map((v) => `${v.name} (if needed)`)].join(", ")}
                      </p>
                    ) : null}
                  </div>
                  {open ? <BookTimeButton pollId={poll.id} optionId={option.id} label={label} best={best === option.id} /> : null}
                </li>
              );
            })}
          </ul>
          {open ? <p className="hint mt-3">Booking a time makes a booking for everyone who said yes or “if needed”, with the usual emails and calendar invites.</p> : null}
        </section>

        {poll.status !== "booked" ? (
          <form action={closePollAction.bind(null, poll.id, open)}>
            <button className="btn-ghost btn-sm">{open ? "Close voting" : "Reopen voting"}</button>
          </form>
        ) : null}
      </div>
    </>
  );
}

export default function PollPage(props: PageProps<"/app/polls/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Poll {...props} />
    </Suspense>
  );
}
