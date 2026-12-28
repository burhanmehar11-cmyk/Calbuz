"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type { BookingQuestion } from "@/db/schema";
import { hasOptions, MAX_LABEL, MAX_QUESTIONS, newQuestionId, QUESTION_TYPES } from "@/lib/booking-questions";

/** Edits the extra questions (custom fields) clients answer when booking; posts them as JSON in "questions". */
export function QuestionsEditor({ items, onChange }: { items: BookingQuestion[]; onChange: (items: BookingQuestion[]) => void }) {
  const update = (i: number, patch: Partial<BookingQuestion>) => onChange(items.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const move = (i: number, by: number) => {
    const next = [...items];
    const [q] = next.splice(i, 1);
    next.splice(i + by, 0, q);
    onChange(next);
  };

  return (
    <section className="card space-y-4 p-5" data-testid="booking-questions">
      <input type="hidden" name="questions" value={JSON.stringify(items)} />
      <div>
        <h2 className="font-bold">Booking questions</h2>
        <p className="text-sm text-muted">Name, phone and email are always asked. Add your own fields for anything else you need to know.</p>
      </div>
      {items.map((q, i) => {
        const type = QUESTION_TYPES.find((t) => t.id === q.type) ?? QUESTION_TYPES[0];
        return (
          <div key={q.id} className="space-y-3 rounded-[12px] border border-line p-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                className="field min-w-0 flex-1"
                aria-label={`Question ${i + 1}`}
                placeholder={type.example}
                value={q.label}
                maxLength={MAX_LABEL}
                onChange={(e) => update(i, { label: e.target.value })}
              />
              <select
                className="field sm:w-44"
                aria-label="Answer type"
                value={type.id}
                onChange={(e) => update(i, { type: e.target.value as BookingQuestion["type"] })}
              >
                {QUESTION_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </div>
            {hasOptions(q.type) ? (
              <input
                className="field"
                aria-label="Choices"
                placeholder="Choices, separated by commas"
                value={(q.options ?? []).join(", ")}
                onChange={(e) => update(i, { options: e.target.value.split(",").map((o) => o.trimStart()) })}
              />
            ) : null}
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" className="size-4 accent-brand" checked={q.required} onChange={(e) => update(i, { required: e.target.checked })} />
                {q.type === "checkbox" ? "Must be ticked to book" : "Required"}
              </label>
              <span className="flex-1" />
              <button type="button" className="btn-ghost btn-sm btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                <ArrowUp size={16} />
              </button>
              <button type="button" className="btn-ghost btn-sm btn" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                <ArrowDown size={16} />
              </button>
              <button type="button" className="btn-ghost btn-sm btn text-alert" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Remove question">
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        );
      })}
      {items.length < MAX_QUESTIONS ? (
        <button
          type="button"
          className="btn-secondary btn-sm btn"
          onClick={() => onChange([...items, { id: newQuestionId(), label: "", type: "text", required: false }])}
        >
          <Plus size={16} /> Add a question
        </button>
      ) : null}
    </section>
  );
}
