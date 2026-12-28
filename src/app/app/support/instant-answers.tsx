"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Mail, MessageSquare } from "lucide-react";
import { AnswerSearch } from "@/components/answer-search";
import type { AnswerGroup } from "@/lib/support-answers";

/**
 * Searchable instant answers, then "Still need help?" with the two ways to reach
 * the team. The contact form (passed in) opens on demand, or straight away with ?contact=1.
 */
export function InstantAnswers({ answers, hello, startOpen, children }: { answers: AnswerGroup[]; hello: string; startOpen: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  const formRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && !startOpen) formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [open, startOpen]);

  return (
    <div className="space-y-6">
      <section className="card p-5">
        <h2 className="font-bold text-ink">Instant answers</h2>
        <p className="mt-1 text-sm text-muted">Quick answers to the questions we hear most.</p>
        <AnswerSearch answers={answers} emptyHint="Our team can help: contact support below." />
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
