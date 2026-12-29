"use client";

import { useT } from "@/components/lang";
import { useActionState, useEffect } from "react";
import { ArrowRight } from "lucide-react";
import { openPage, thenOpenPage } from "@/components/booking-tags";
import { FormError } from "@/components/form-error";
import type { RoutingQuestion } from "@/lib/routing";
import { submitRouting } from "./actions";

export function RoutingFormView({ businessSlug, formSlug, questions }: { businessSlug: string; formSlug: string; questions: RoutingQuestion[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(submitRouting.bind(null, businessSlug, formSlug), undefined);
  const to = state?.to;
  useEffect(() => {
    if (to) openPage(to);
  }, [to]);
  const busy = pending || !!to;
  if (state?.message)
    return (
      <div className="card p-6" role="status" data-testid="routing-message">
        <p className="whitespace-pre-line text-[15px] text-ink">{t.known(state.message)}</p>
      </div>
    );
  return (
    <form action={action} onSubmit={thenOpenPage(action)} className="card space-y-5 p-5" data-testid="routing-form">
      {questions.map((q) => {
        const id = `q_${q.id}`;
        const label = (
          <label className="label" htmlFor={id}>
            {q.label}
            {q.required ? null : <span className="font-normal text-muted"> {t("(optional)")}</span>}
          </label>
        );
        if (q.type === "choice")
          return (
            <fieldset key={q.id}>
              <legend className="label">
                {q.label}
                {q.required ? null : <span className="font-normal text-muted"> {t("(optional)")}</span>}
              </legend>
              <div className="grid gap-2">
                {q.options.map((o) => (
                  <label key={o} className="flex cursor-pointer items-center gap-3 rounded-[12px] border border-edge/60 bg-surface px-3.5 py-3 has-[:checked]:border-brand has-[:checked]:bg-tint">
                    <input type="radio" name={id} value={o} required={q.required} className="size-4 accent-[var(--color-brand)]" />
                    <span className="font-semibold text-ink">{o}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          );
        if (q.type === "text")
          return (
            <div key={q.id}>
              {label}
              <textarea className="field min-h-24" id={id} name={id} required={q.required} maxLength={500} />
            </div>
          );
        return (
          <div key={q.id}>
            {label}
            <input
              className="field"
              id={id}
              name={id}
              type={q.type === "email" ? "email" : "text"}
              autoComplete={q.type === "email" ? "email" : "name"}
              required={q.required}
              maxLength={200}
            />
          </div>
        );
      })}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      {state?.error ? <FormError message={state.error} /> : null}
      <button className="btn-primary w-full" disabled={busy}>
        {busy ? t("One moment…") : t("Continue")} <ArrowRight className="rtl:rotate-180" size={18} />
      </button>
    </form>
  );
}
