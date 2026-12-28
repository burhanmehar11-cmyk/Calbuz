import Link from "next/link";
import { ArrowUpRight, BookOpen, Mail, MessageSquare } from "lucide-react";
import { AnswerSearch } from "@/components/answer-search";
import { JsonLd } from "@/components/landing/json-ld";
import { guides } from "@/lib/guides";
import { pageMetadata, siteUrl } from "@/lib/seo";
import { helloAddress } from "@/server/platform-email";
import { liveAnswers } from "@/server/site-content";

export const metadata = pageMetadata(
  "/help", "CalBuz help centre: answers and scheduling guides",
  "Quick answers to common CalBuz questions, plus guides to taking bookings on your website, syncing calendars and sending reminders.",
);

export default function GuidesPage() {
  const hello = helloAddress();
  const answers = liveAnswers();
  return (
    <div className="mx-auto max-w-6xl px-5 py-14 sm:py-20">
      <JsonLd data={{
        "@graph": [
          {
            "@type": "FAQPage",
            url: siteUrl("/help"),
            mainEntity: answers.flatMap((g) => g.answers).map((a) => ({ "@type": "Question", name: a.q, acceptedAnswer: { "@type": "Answer", text: a.a } })),
          },
        ],
      }} />
      <header className="max-w-3xl">
        <p className="flex items-center gap-2 font-bold text-brand"><BookOpen size={20} /> CalBuz help centre</p>
        <h1 className="mt-4 text-4xl font-bold tracking-tight sm:text-6xl">How can we help?</h1>
        <p className="mt-5 text-lg text-muted">Quick answers to common questions, and guides to building a booking page that keeps your day on time.</p>
      </header>

      <section aria-labelledby="answers" className="mt-10 grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="rounded-3xl border border-line bg-surface p-6 sm:p-7">
          <h2 id="answers" className="text-2xl font-bold tracking-tight">Instant answers</h2>
          <p className="mt-1 text-muted">The questions we hear most. Links open your CalBuz dashboard.</p>
          <AnswerSearch answers={answers} emptyHint="Our team can help: contact support." />
        </div>
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start" data-testid="help-contact">
          <div className="rounded-3xl border border-tint bg-tint p-6">
            <h2 className="text-lg font-bold">Didn&rsquo;t find your answer?</h2>
            <p className="mt-1 text-sm text-muted">A real person reads every message. We usually answer within one working day.</p>
            <div className="mt-4 flex flex-col gap-2">
              <Link href="/app/support?contact=1" className="btn-primary btn-sm justify-center">
                <MessageSquare size={15} /> Contact support
              </Link>
              <a href={`mailto:${hello}`} className="btn-secondary btn-sm justify-center">
                <Mail size={15} /> Email {hello}
              </a>
            </div>
            <p className="mt-3 text-xs text-muted">Contact support opens your dashboard; sign in first if asked.</p>
          </div>
          <p className="px-1 text-sm text-muted">
            Booked an appointment with a business? <Link className="font-semibold text-brand" href="/support">Get help with your booking →</Link>
          </p>
        </aside>
      </section>

      <h2 className="mt-16 text-3xl font-bold tracking-tight">Guides</h2>
      <div className="mt-6 grid gap-5 md:grid-cols-2">
        {guides.map(({ slug, title, description, category }, i) => (
          <Link key={slug} href={`/help/${slug}`}
            className={`group rounded-3xl border p-7 transition-colors hover:border-brand ${i === 0 ? "border-tint bg-tint" : "border-line"}`}>
            <span className="flex items-center justify-between gap-3 text-sm font-bold text-brand">
              {category} <ArrowUpRight className="transition-transform group-hover:translate-x-1" />
            </span>
            <h3 className="mt-5 text-2xl font-bold tracking-tight">{title}</h3>
            <p className="mt-3 leading-relaxed text-muted">{description}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
