"use client";

import { useActionState, useState } from "react";
import { Users } from "lucide-react";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import { setDoneBy } from "./actions";

/** "Someone else did it" on a visit that has started: reports and commission go by who did it. */
export function DoneBy({ bookingId, current, team }: { bookingId: string; current: { id: string; name: string } | null; team: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(setDoneBy.bind(null, bookingId), undefined);
  if (!open)
    return (
      <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(true)}>
        <Users size={15} aria-hidden /> {current ? "Someone else did it" : "Who did it?"}
      </button>
    );
  // Someone who has left still did what they did.
  const people = current && !team.some((p) => p.id === current.id) ? [...team, current] : team;
  return (
    <form action={action} onSubmit={keepFields(action)} className="basis-full space-y-2" data-testid="done-by">
      <div className="flex max-w-md flex-wrap gap-2">
        <select className="field min-w-0 flex-1 basis-48 py-1.5" name="staffId" aria-label="Who did it" defaultValue={current?.id ?? ""}>
          <option value="">Nobody from the team</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <SubmitButton className="btn-primary btn-sm min-h-11" busy={pending}>Save</SubmitButton>
        <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setOpen(false)}>Close</button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}
