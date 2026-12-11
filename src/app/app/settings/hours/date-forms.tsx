"use client";

import { useActionState } from "react";
import { addClosedDate, addSpecialHours } from "../../actions";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";

export function ClosedDateForm() {
  const [state, action] = useActionState(addClosedDate, undefined);
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input className="field w-44" type="date" name="date" required aria-label="Date" />
        <input className="field min-w-40 flex-1" name="name" placeholder="Reason, e.g. Family wedding" aria-label="Reason" />
        <SubmitButton className="btn-secondary" pendingText="Adding…">Close this day</SubmitButton>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

export function SpecialHoursForm() {
  const [state, action] = useActionState(addSpecialHours, undefined);
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input className="field w-44" type="date" name="date" required aria-label="Date" />
        <input className="field w-32" type="time" name="start" required aria-label="Opens" />
        <span className="text-muted">to</span>
        <input className="field w-32" type="time" name="end" required aria-label="Closes" />
        <input className="field min-w-40 flex-1" name="note" placeholder="e.g. Ramadan hours" aria-label="Note" />
        <SubmitButton className="btn-secondary" pendingText="Adding…">Add</SubmitButton>
      </div>
      <FormStatus state={state} />
    </form>
  );
}
