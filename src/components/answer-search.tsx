"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { answerMatches, type AnswerGroup } from "@/lib/support-answers";

/** Searchable instant answers, grouped by topic. Used in the app's Help & support and the public help centre. */
export function AnswerSearch({ answers, emptyHint }: { answers: AnswerGroup[]; emptyHint: string }) {
  const [query, setQuery] = useState("");
  const groups = answers.map((g) => ({ ...g, answers: g.answers.filter((a) => answerMatches(a, query)) })).filter((g) => g.answers.length);
  const searching = query.trim().length > 0;
  return (
    <>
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
              No instant answer for &ldquo;{query.trim()}&rdquo;. {emptyHint}
            </p>
          ) : null}
        </div>
    </>
  );
}
