"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type { BookingQuestion } from "@/db/schema";

const TYPES: { id: BookingQuestion["type"]; label: string }[] = [
  { id: "text", label: "Short answer" },
  { id: "textarea", label: "Paragraph" },
  { id: "select", label: "Choose one" },
];

const newId = () => Math.random().toString(36).slice(2, 10);

/** Edits the extra questions clients answer when booking; posts them as JSON in "questions". */
export function QuestionsEditor({ initial }: { initial: BookingQuestion[] }) {
  const [items, setItems] = useState(initial);
  const update = (i: number, patch: Partial<BookingQuestion>) =>
    setItems((list) => list.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const move = (i: number, by: number) =>
    setItems((list) => {
      const next = [...list];
      const [q] = next.splice(i, 1);
      next.splice(i + by, 0, q);
      return next;
    });

  return (
    <section className="card space-y-4 p-5">
      <input type="hidden" name="questions" value={JSON.stringify(items)} />
      <div>
        <h2 className="font-bold">Booking questions</h2>
        <p className="text-sm text-muted">Name, phone and email are always asked. Add anything else you need to know.</p>
      </div>
      {items.map((q, i) => (
        <div key={q.id} className="space-y-3 rounded-[12px] border border-line p-4">
          <div className="flex gap-2">
            <input
              className="field flex-1"
              aria-label={`Question ${i + 1}`}
              placeholder="e.g. Any allergies we should know about?"
              value={q.label}
              maxLength={200}
              onChange={(e) => update(i, { label: e.target.value })}
            />
            <select
              className="field w-40"
              aria-label="Answer type"
              value={q.type}
              onChange={(e) => update(i, { type: e.target.value as BookingQuestion["type"] })}
            >
              {TYPES.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </div>
          {q.type === "select" ? (
            <div>
              <input
                className="field"
                aria-label="Choices"
                placeholder="Choices, separated by commas"
                value={(q.options ?? []).join(", ")}
                onChange={(e) => update(i, { options: e.target.value.split(",").map((o) => o.trimStart()) })}
              />
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" className="size-4 accent-brand" checked={q.required} onChange={(e) => update(i, { required: e.target.checked })} />
              Required
            </label>
            <span className="flex-1" />
            <button type="button" className="btn-ghost btn-sm btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
              <ArrowUp size={16} />
            </button>
            <button type="button" className="btn-ghost btn-sm btn" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
              <ArrowDown size={16} />
            </button>
            <button type="button" className="btn-ghost btn-sm btn text-alert" onClick={() => setItems((l) => l.filter((_, j) => j !== i))} aria-label="Remove question">
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      ))}
      {items.length < 10 ? (
        <button
          type="button"
          className="btn-secondary btn-sm btn"
          onClick={() => setItems((l) => [...l, { id: newId(), label: "", type: "text", required: false }])}
        >
          <Plus size={16} /> Add a question
        </button>
      ) : null}
    </section>
  );
}
