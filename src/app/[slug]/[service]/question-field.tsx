"use client";

import { useT } from "@/components/lang";
import { useState } from "react";
import type { BookingQuestion } from "@/db/schema";

const Optional = () => <span className="font-normal text-muted"> {useT()("(optional)")}</span>;

/** How each kind of one-line answer is typed. The server checks them all again (src/lib/booking-answers.ts). */
const INPUTS: Partial<Record<BookingQuestion["type"], React.InputHTMLAttributes<HTMLInputElement>>> = {
  text: { maxLength: 300 },
  number: { type: "number", step: "any", inputMode: "decimal" },
  date: { type: "date", max: "9999-12-31" },
  phone: { type: "tel", inputMode: "tel", maxLength: 40, autoComplete: "off" },
  url: { inputMode: "url", maxLength: 500, placeholder: "https://", autoCapitalize: "none", autoComplete: "off", spellCheck: false },
};

/** One of the business's own questions on the booking form. */
export function QuestionField({ question: q }: { question: BookingQuestion }) {
  const t = useT();
  const id = `q_${q.id}`;
  if (q.type === "checkbox") {
    return (
      <label className="flex items-start gap-3 rounded-[12px] border border-line bg-surface p-4">
        <input type="checkbox" name={id} required={q.required} className="mt-0.5 size-5 shrink-0 accent-brand" />
        <span className="min-w-0 font-semibold break-words">
          {q.label}
          {q.required ? null : <Optional />}
        </span>
      </label>
    );
  }
  if (q.type === "multiselect") return <SeveralField question={q} />;
  return (
    <div>
      <label className="label" htmlFor={id}>
        {q.label}
        {q.required ? null : <Optional />}
      </label>
      {q.type === "select" ? (
        <select className="field" id={id} name={id} required={q.required} defaultValue="">
          <option value="" disabled={q.required}>
            {t("Choose…")}
          </option>
          {(q.options ?? []).map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
      ) : q.type === "textarea" ? (
        <textarea className="field min-h-20" id={id} name={id} required={q.required} maxLength={1000} />
      ) : (
        <input className="field" id={id} name={id} required={q.required} {...INPUTS[q.type]} />
      )}
    </div>
  );
}

function SeveralField({ question: q }: { question: BookingQuestion }) {
  const [picked, setPicked] = useState(0);
  return (
    <fieldset>
      <legend className="label">
        {q.label}
        {q.required ? null : <Optional />}
      </legend>
      <div className="flex flex-wrap gap-2">
        {(q.options ?? []).map((o) => (
          <label
            key={o}
            className="btn-sm btn border border-edge/70 bg-surface text-ink has-checked:border-brand has-checked:bg-tint has-checked:text-brand has-focus-visible:ring-2 has-focus-visible:ring-brand"
          >
            <input
              type="checkbox"
              name={`q_${q.id}`}
              value={o}
              // Browsers can't require "at least one of these", so each is required until one is ticked.
              required={q.required && picked === 0}
              onChange={(e) => setPicked((n) => n + (e.target.checked ? 1 : -1))}
              className="size-4 accent-brand"
            />
            {o}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
