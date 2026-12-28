import type { Metadata } from "next";
import { Suspense } from "react";
import { Check, X } from "lucide-react";
import { PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import { hasPro } from "@/lib/access";
import { requireBusiness } from "@/server/auth";
import { aiReady } from "@/server/ai/client";
import { aiMonth } from "@/server/ai/usage";
import { bookingPageUrl } from "@/server/messages";
import { AssistantForm } from "./form";

export const metadata: Metadata = { title: "AI assistant" };

const DOES = [
  "Answers questions from your services, prices, opening hours, booking policy and notes, in the client’s language.",
  "Finds free times when a client says something like “Friday after work”, and links to them.",
  "Suggests the service that fits, or sends clients to you when it doesn’t know.",
];
const DOESNT = [
  "Book, change or cancel anything. Clients still choose a time and confirm it themselves.",
  "See your clients, your bookings or your calendars.",
];

function Points({ list, icon: Icon, tone }: { list: string[]; icon: typeof Check; tone: string }) {
  return (
    <ul className="mt-2 space-y-2 text-sm">
      {list.map((t) => (
        <li key={t} className="flex gap-2.5">
          <Icon size={17} className={`mt-0.5 shrink-0 ${tone}`} aria-hidden /> <span className="text-muted">{t}</span>
        </li>
      ))}
    </ul>
  );
}

function About() {
  return (
    <section className="card grid gap-5 p-5 sm:grid-cols-2">
      <div>
        <h2 className="font-bold">What it does</h2>
        <Points list={DOES} icon={Check} tone="text-success" />
      </div>
      <div>
        <h2 className="font-bold">What it can&rsquo;t do</h2>
        <Points list={DOESNT} icon={X} tone="text-muted" />
      </div>
    </section>
  );
}

async function AssistantSettings() {
  const { business: b } = await requireBusiness();
  if (!aiReady()) return <p className="card p-5 text-muted">The AI assistant isn&rsquo;t available yet.</p>;
  if (!hasPro(b))
    return (
      <div className="space-y-6">
        <PlanLock feature="AI assistant for your booking page" />
        <About />
      </div>
    );
  const month = await aiMonth(b, "assistant");
  const resets = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(month.resets);
  return (
    <div className="space-y-6">
      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-bold">AI assistant on your booking page</h2>
          <p className="text-sm text-muted">Clients can ask a question or say when they&rsquo;d like to come, day or night.</p>
        </div>
        <AssistantForm on={b.aiAssistant} notes={b.aiAssistantNotes ?? ""} />
      </section>
      <section className="card p-5" data-testid="assistant-usage">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-bold">Replies this month</h2>
          <p className="text-sm font-semibold">{month.used} of {month.limit}</p>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-tint" role="presentation">
          <div className="h-full rounded-full bg-brand" style={{ width: `${(month.used / month.limit) * 100}%` }} />
        </div>
        <p className="mt-3 text-sm text-muted">
          Starts again on {resets}. When they run out, the assistant is hidden until then and clients book as usual.
          {b.aiAssistant ? (
            <> <a href={bookingPageUrl(b)} target="_blank" rel="noopener" className="font-semibold text-brand">Try it on your booking page</a>.</>
          ) : null}
        </p>
      </section>
      <About />
      <section className="card p-5">
        <h2 className="font-bold">Privacy</h2>
        <p className="mt-1 text-sm text-muted">
          Clients&rsquo; questions, and what your booking page and notes say, go to Anthropic, which runs the AI. CalBuz doesn&rsquo;t keep the chats, and nothing from your
          calendars is sent. If your business has a privacy notice, mention the assistant in it.
        </p>
      </section>
    </div>
  );
}

export default function AssistantPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AssistantSettings />
    </Suspense>
  );
}
