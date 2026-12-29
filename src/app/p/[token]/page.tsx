import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CalendarCheck, Clock } from "lucide-react";
import { Brand, BusinessHeader } from "@/components/business-header";
import { BookingThemeFooter } from "@/components/booking-footer";
import { zoneLabel } from "@/lib/time";
import { mainLanguage, pageLanguage, pageWords } from "@/server/page-language";
import { clientMetadata } from "@/server/client-metadata";
import { getPollByToken, tally } from "@/server/polls";
import { VoteForm } from "./vote-form";

export async function generateMetadata({ params }: PageProps<"/p/[token]">): Promise<Metadata> {
  const data = await getPollByToken((await params).token);
  const robots = { index: false };
  return data ? clientMetadata(data.business, { title: data.poll.title, description: pageWords(mainLanguage(data.business))("Pick the times that suit you."), robots }) : { title: "Meeting poll", robots };
}

async function PublicPoll({ params }: PageProps<"/p/[token]">) {
  const { token } = await params;
  const data = await getPollByToken(token);
  if (!data) notFound();
  const { poll, business, service } = data;
  const t = await pageLanguage(business);
  const tz = business.timezone;
  const options = tally(data)
    .filter((o) => o.option.startAt > new Date())
    .map((o) => ({
      id: o.option.id,
      label: `${t.date(o.option.startAt, tz)}${t.comma}${t.time(o.option.startAt, tz)}`,
      yes: o.yes.length,
      maybe: o.maybe.length,
    }));
  return (
    <Brand business={business} t={t}>
      <BusinessHeader business={business} compact />
      <h1 className="mt-6 text-2xl font-bold">{poll.title}</h1>
      <p className="mt-1 flex items-center gap-1.5 text-[15px] text-muted">
        <Clock size={15} /> {t("{service} · {n} min · times in {zone}", { service: service.name, n: service.durationMinutes, zone: tz === "UTC" ? "UTC" : `${tz.replace(/_/g, " ")} (${zoneLabel(new Date(), tz)})` })}
      </p>
      {poll.note ? <p className="mt-3 whitespace-pre-line text-[15px]" dir="auto">{poll.note}</p> : null}
      <div className="mt-6">
        {poll.status === "booked" && poll.chosenStart ? (
          <p role="status" data-testid="poll-decided" className="card flex items-start gap-3 p-5">
            <CalendarCheck className="text-success" />
            <span>
              <span className="block font-bold">
                {t("{name} chose {date} at {time}.", { name: business.name, date: t.longDate(poll.chosenStart, tz), time: t.time(poll.chosenStart, tz) })}
              </span>
              <span className="text-sm text-muted">{t("If you said yes or “if needed”, your booking is in your email.")}</span>
            </span>
          </p>
        ) : poll.status === "closed" || options.length === 0 ? (
          <p className="card p-5 text-muted" data-testid="poll-closed">
            {t("Voting has closed for this poll.")}
          </p>
        ) : (
          <>
            <p className="mb-3 text-sm text-muted">{t("Mark every time you could make. {name} will book the one that suits most people.", { name: business.name })}</p>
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
