"use client";

import { Plus, X } from "lucide-react";
import { useActionState, useState } from "react";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import { createPollAction } from "./actions";

const MAX = 12;

export function NewPollForm({ services, today }: { services: { id: string; name: string; minutes: number }[]; today: string }) {
  const [state, action, pending] = useActionState(createPollAction, undefined);
  const [rows, setRows] = useState(() => [0, 1, 2]);
  const [next, setNext] = useState(3);
  return (
    <form action={action} onSubmit={keepFields(action)} className="space-y-4" data-testid="new-poll">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="label">
          Title
          <input className="field" name="title" required maxLength={120} placeholder="Project kickoff" />
        </label>
        <label className="label">
          Meeting
          <select className="field" name="serviceId" required>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.minutes} min
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="label">
        Note <span className="font-normal text-muted">(optional)</span>
        <textarea className="field min-h-16" name="note" maxLength={1000} placeholder="Pick every time that works for you." />
      </label>
      <fieldset>
        <legend className="label">Times to offer</legend>
        <div className="space-y-2">
          {rows.map((id, i) => (
            <div key={id} className="flex items-center gap-2">
              <input className="field" type="date" name="date" min={today} aria-label={`Date ${i + 1}`} required={i < 2} />
              <input className="field w-36" type="time" name="time" step={300} aria-label={`Start ${i + 1}`} required={i < 2} />
              {rows.length > 2 ? (
                <button type="button" className="btn-ghost btn-sm" aria-label={`Remove time ${i + 1}`} onClick={() => setRows((r) => r.filter((x) => x !== id))}>
                  <X size={16} />
                </button>
              ) : null}
            </div>
          ))}
        </div>
        {rows.length < MAX ? (
          <button
            type="button"
            className="btn-ghost btn-sm mt-2 text-brand"
            onClick={() => {
              setRows((r) => [...r, next]);
              setNext((n) => n + 1);
            }}
          >
            <Plus size={16} /> Add a time
          </button>
        ) : null}
        <p className="hint">Times are in your business’s time zone. Voters see them in theirs.</p>
      </fieldset>
      <SubmitButton busy={pending} className="btn-primary">Create poll</SubmitButton>
      <FormStatus state={state} />
    </form>
  );
}
