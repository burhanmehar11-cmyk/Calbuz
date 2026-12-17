"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Mail, MessageSquare, Search } from "lucide-react";
import { answerMatches, SUPPORT_ANSWERS } from "@/lib/support-answers";

/**
 * Searchable instant answers, then "Still need help?" with the two ways to reach
 * the team. The contact form (passed in) opens on demand, or straight away with ?contact=1.
 */
export function InstantAnswers({ hello, startOpen, children }: { hello: string; startOpen: boolean; children: ReactNode }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(startOpen);
  const formRef = useRef<HTMLDivElement>(null);
  const groups = SUPPORT_ANSWERS.map((g) => ({ ...g, answers: g.answers.filter((a) => answerMatches(a, query)) })).filter((g) => g.answers.length);
  const searching = query.trim().length > 0;

  useEffect(() => {
    if (open && !startOpen) formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [open, startOpen]);

  return (
    <div className="space-y-6">
      <section className="card p-5">
        <h2 className="font-bold text-ink">Instant answers</h2>
        <p className="mt-1 text-sm text-muted">Quick answers to the questions we hear most.</p>
        <label className="relative mt-4 block">
          <span className="sr-only">Search instant answers</span>
          <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="search"
            className="field pl-10"
            placeholder="Search, e.g. reminders, cancel, Google Calendar"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="mt-5 space-y-5" data-testid="instant-answers">
          {groups.map((g) => (
            <div key={g.title}>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.08em] text-muted">{g.title}</h3>
              <ul className="divide-y divide-line rounded-[14px] border border-line">
                {g.answers.map((a) => (
                  <li key={a.q}>
                    <details className="group" open={searching && groups.reduce((n, x) => n + x.answers.length, 0) <= 2}>
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold text-ink hover:bg-canvas [&::-webkit-details-marker]:hidden">
                        {a.q}
                        <ChevronDown size={17} className="shrink-0 text-muted transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="px-4 pb-4 text-sm leading-relaxed text-ink">
                        <p>{a.a}</p>
                        {a.link ? (
                          <Link href={a.link.href} className="mt-2 inline-block font-bold text-brand hover:underline">
                            {a.link.label} →
                          </Link>
                        ) : null}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {!groups.length ? (
            <p className="rounded-[14px] bg-canvas px-4 py-3 text-sm text-muted">
              No instant answer for &ldquo;{query.trim()}&rdquo;. Our team can help: contact support below.
            </p>
          ) : null}
        </div>
      </section>

      <section className="card flex flex-wrap items-center justify-between gap-4 p-5" data-testid="still-need-help">
        <div>
          <h2 className="font-bold text-ink">Didn&rsquo;t find your answer?</h2>
          <p className="mt-1 text-sm text-muted">A real person reads every message. We usually answer within one working day.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary btn-sm" onClick={() => setOpen(true)} aria-expanded={open}>
            <MessageSquare size={15} /> Contact support
          </button>
          <a href={`mailto:${hello}`} className="btn-secondary btn-sm">
            <Mail size={15} /> Email {hello}
          </a>
        </div>
      </section>

      {open ? (
        <div ref={formRef} className="scroll-mt-20">
          {children}
        </div>
      ) : null}
    </div>
  );
}
