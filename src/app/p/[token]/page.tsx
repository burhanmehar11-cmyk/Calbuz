import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CalendarCheck, Clock } from "lucide-react";
import { Brand, BusinessHeader } from "@/components/business-header";
import { BookingThemeFooter } from "@/components/booking-footer";
import { formatDate, formatLongDate, formatTime, zoneLabel } from "@/lib/time";
import { clientMetadata } from "@/server/client-metadata";
import { getPollByToken, tally } from "@/server/polls";
import { VoteForm } from "./vote-form";

export async function generateMetadata({ params }: PageProps<"/p/[token]">): Promise<Metadata> {
  const data = await getPollByToken((await params).token);
  const robots = { index: false };
  return data ? clientMetadata(data.business, { title: data.poll.title, description: `Pick the times that suit you.`, robots }) : { title: "Meeting poll", robots };
}

async function PublicPoll({ params }: PageProps<"/p/[token]">) {
  const { token } = await params;
  const data = await getPollByToken(token);
  if (!data) notFound();
  const { poll, business, service } = data;
  const tz = business.timezone;
  const options = tally(data)
    .filter((t) => t.option.startAt > new Date())
    .map((t) => ({
      id: t.option.id,
      label: `${formatDate(t.option.startAt, tz)}, ${formatTime(t.option.startAt, tz)}`,
      yes: t.yes.length,
      maybe: t.maybe.length,
    }));
  return (
    <Brand business={business}>
      <BusinessHeader business={business} compact />
      <h1 className="mt-6 text-2xl font-bold">{poll.title}</h1>
      <p className="mt-1 flex items-center gap-1.5 text-[15px] text-muted">
        <Clock size={15} /> {service.name} · {service.durationMinutes} min · times in {tz === "UTC" ? "UTC" : `${tz.replace(/_/g, " ")} (${zoneLabel(new Date(), tz)})`}
      </p>
      {poll.note ? <p className="mt-3 whitespace-pre-line text-[15px]">{poll.note}</p> : null}
      <div className="mt-6">
        {poll.status === "booked" && poll.chosenStart ? (
          <p role="status" data-testid="poll-decided" className="card flex items-start gap-3 p-5">
            <CalendarCheck className="text-success" />
            <span>
              <span className="block font-bold">
                {business.name} chose {formatLongDate(poll.chosenStart, tz)} at {formatTime(poll.chosenStart, tz)}.
              </span>
              <span className="text-sm text-muted">If you said yes or “if needed”, your booking is in your email.</span>
            </span>
          </p>
        ) : poll.status === "closed" || options.length === 0 ? (
          <p className="card p-5 text-muted" data-testid="poll-closed">
            Voting has closed for this poll.
          </p>
        ) : (
          <>
            <p className="mb-3 text-sm text-muted">Mark every time you could make. {business.name} will book the one that suits most people.</p>
            <VoteForm token={poll.token} options={options} />
          </>
        )}
      </div>
    </Brand>
  );
}

export default function PollPage(props: PageProps<"/p/[token]">) {
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[12px] bg-surface/60" />}>
        <PublicPoll {...props} />
      </Suspense>
      <BookingThemeFooter />
    </main>
  );
}
