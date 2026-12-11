"use client";

import { useActionState, useState } from "react";
import { saveHours } from "../../actions";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// Show the week starting Monday, as most local businesses think of it.
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export interface DayHours {
  open: boolean;
  start: string;
  end: string;
}

export function HoursForm({ initial }: { initial: DayHours[] }) {
  const [state, action] = useActionState(saveHours, undefined);
  const [days, setDays] = useState(initial);
  const update = (i: number, patch: Partial<DayHours>) =>
    setDays((prev) => prev.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  return (
    <form action={action} className="card space-y-4 p-5">
      <h2 className="font-bold">Weekly hours</h2>
      <ul className="space-y-2">
        {ORDER.map((i) => {
          const d = days[i];
          return (
            <li key={i} className="flex flex-wrap items-center gap-3">
              <label className="flex w-36 items-center gap-2.5 font-semibold">
                <input
                  type="checkbox"
                  name={`open-${i}`}
                  checked={d.open}
                  onChange={(e) => update(i, { open: e.target.checked })}
                  className="size-5 accent-brand"
                />
                {DAYS[i]}
              </label>
              {d.open ? (
                <div className="flex items-center gap-2">
                  <input className="field w-32" type="time" name={`start-${i}`} value={d.start} onChange={(e) => update(i, { start: e.target.value })} aria-label={`${DAYS[i]} opens`} />
                  <span className="text-muted">to</span>
                  <input className="field w-32" type="time" name={`end-${i}`} value={d.end} onChange={(e) => update(i, { end: e.target.value })} aria-label={`${DAYS[i]} closes`} />
                  {i === 1 ? (
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      onClick={() => setDays((prev) => prev.map((x, j) => (j >= 2 && j <= 6 && x.open ? { ...x, start: d.start, end: d.end } : x)))}
                    >
                      Copy to open days
                    </button>
                  ) : null}
                </div>
              ) : (
                <span className="text-muted">Closed</span>
              )}
            </li>
          );
        })}
      </ul>
      <FormStatus state={state} />
      <SubmitButton>Save hours</SubmitButton>
    </form>
  );
}
