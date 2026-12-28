"use client";

import { useRef, useState, useTransition } from "react";
import { Check, Plus, Sparkles, X } from "lucide-react";
import { FormError } from "@/components/form-error";
import type { BookingQuestion } from "@/db/schema";
import { MAX_QUESTIONS, QUESTION_TYPES } from "@/lib/booking-questions";
import { writeService, type Written } from "./write-action";

const typeName = (q: BookingQuestion) => {
  const label = QUESTION_TYPES.find((t) => t.id === q.type)?.label ?? "";
  return q.options?.length ? `${label}: ${q.options.join(", ")}` : label;
};

/** Drafts the description and a few booking questions. The owner chooses what goes into the form. */
export function WriteWithAi({
  description,
  onDescription,
  questions,
  onQuestion,
}: {
  description: string;
  onDescription: (text: string) => void;
  questions: BookingQuestion[];
  onQuestion: (q: BookingQuestion) => void;
}) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [result, setResult] = useState<Written>();
  /** The description before "Use this text", for undoing it. */
  const [before, setBefore] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const panel = useRef<HTMLDivElement>(null);
  const draft = result && "draft" in result ? result.draft : null;

  const write = () => {
    const form = panel.current?.closest("form");
    if (!form || pending) return;
    const fd = new FormData(form);
    const field = (name: string) => String(fd.get(name) ?? "");
    const place = form.querySelector<HTMLSelectElement>("#locationKind")?.selectedOptions[0]?.text ?? "";
    setBefore(null);
    start(async () => {
      setResult(
        await writeService({
          name: field("name"), kind: field("kind"), minutes: Number(field("durationMinutes")), price: field("price"), where: place, description, notes,
        }).catch(() => ({ error: "We couldn't reach CalBuz. Check your connection and try again." })),
      );
    });
  };

  if (!open)
    return (
      <button type="button" className="btn-ghost btn-sm mt-2 text-brand" onClick={() => setOpen(true)}>
        <Sparkles size={16} aria-hidden /> Write with AI
      </button>
    );
  return (
    <div ref={panel} className="mt-3 space-y-3 rounded-[12px] border border-line bg-tint/40 p-4" data-testid="write-with-ai">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-bold"><Sparkles size={17} className="text-brand" aria-hidden /> Write with AI</p>
        <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(false)} aria-label="Close Write with AI"><X size={16} /></button>
      </div>
      <div>
        <label className="label" htmlFor="ai-notes">What should clients know? <span className="font-normal text-muted">(optional)</span></label>
        <textarea
          className="field min-h-20"
          id="ai-notes"
          value={notes}
          maxLength={600}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. includes a wash, for all hair lengths, bring a photo of the look you want"
        />
      </div>
      <button type="button" className="btn-secondary btn-sm" disabled={pending} onClick={write}>
        {pending ? "Writing…" : draft ? "Write another" : "Write a draft"}
      </button>
      {result && "error" in result ? <FormError message={result.error} /> : null}
      {draft ? (
        <div className="space-y-4" aria-live="polite">
          {draft.description ? (
            <div>
              <p className="rounded-[12px] border border-line bg-surface p-3 text-[15px]" dir="auto" data-testid="ai-description">{draft.description}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {before === null ? (
                  <button type="button" className="btn-primary btn-sm" onClick={() => { setBefore(description); onDescription(draft.description); }}>Use this text</button>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1 text-sm font-semibold text-success"><Check size={16} aria-hidden /> In your description</span>
                    <button type="button" className="btn-ghost btn-sm" onClick={() => { onDescription(before); setBefore(null); }}>Undo</button>
                  </>
                )}
              </div>
            </div>
          ) : null}
          {draft.questions.length ? (
            <div>
              <p className="text-sm font-bold">Questions you could ask when they book</p>
              <ul className="mt-1 divide-y divide-line">
                {draft.questions.map((q) => {
                  const added = questions.some((x) => x.id === q.id);
                  return (
                    <li key={q.id} className="flex items-center gap-3 py-2">
                      <span className="min-w-0 flex-1 text-sm">
                        <span className="block font-semibold" dir="auto">{q.label}</span>
                        <span className="text-muted">{typeName(q)}</span>
                      </span>
                      {added ? (
                        <span className="inline-flex items-center gap-1 text-sm font-semibold text-success"><Check size={16} aria-hidden /> Added</span>
                      ) : (
                        <button type="button" className="btn-secondary btn-sm shrink-0" disabled={questions.length >= MAX_QUESTIONS} onClick={() => onQuestion(q)}>
                          <Plus size={16} aria-hidden /> Add
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          <p className="hint">Read it through before you save: AI can get details wrong.</p>
        </div>
      ) : null}
    </div>
  );
}
