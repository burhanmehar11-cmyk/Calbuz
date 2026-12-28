"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import type { CopyScope } from "@/lib/booking-copies";
import { addColleague, askColleagueAgain, changeBookings, type CopyState } from "./actions";

type Named = { id: string; name: string };
type Choices = { services: Named[]; people: Named[] };

function Pills({ field, label, from, on }: { field: string; label: string; from: Named[]; on: string[] | null }) {
  return (
    <fieldset className="mt-3">
      <legend className="text-sm font-semibold">{label}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {from.map((x) => (
          <label key={x.id}>
            <input type="checkbox" name={field} value={x.id} defaultChecked={on?.includes(x.id)} className="peer sr-only" />
            <span className="btn-sm btn cursor-pointer border border-line bg-surface peer-checked:border-brand peer-checked:bg-tint peer-checked:text-brand peer-focus-visible:outline-2 peer-focus-visible:outline-brand">{x.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** All bookings, or only those of some services and people. */
function WhichBookings({ services, people, scope }: Choices & { scope?: CopyScope }) {
  const some = !!(scope?.serviceIds || scope?.staffIds);
  return (
    <fieldset className="group">
      <legend className="label">Which bookings?</legend>
      <div className="mt-1.5 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
        <label className="flex items-center gap-2"><input type="radio" name="which" value="all" defaultChecked={!some} className="size-4 accent-brand" /> All of them</label>
        <label className="flex items-center gap-2"><input type="radio" name="which" value="some" defaultChecked={some} className="size-4 accent-brand" /> Only some</label>
      </div>
      <div className="hidden group-has-[[value=some]:checked]:block">
        <Pills field="services" label="Services" from={services} on={scope?.serviceIds ?? null} />
        {people.length > 1 ? <Pills field="people" label="With these people" from={people} on={scope?.staffIds ?? null} /> : null}
        <p className="hint mt-2">{people.length > 1 ? "Leave a row empty to include everything in it." : "Choose one or more."}</p>
      </div>
    </fieldset>
  );
}

export function AddColleagueForm(choices: Choices) {
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<CopyState, FormData>(addColleague, undefined);
  useEffect(() => {
    if (state?.ok) form.current?.reset();
  }, [state]);
  return (
    <form ref={form} action={action} onSubmit={keepFields(action)} className="space-y-4" data-testid="add-copy">
      <label className="label block max-w-md">Email address<input className="field" name="email" type="email" required maxLength={200} autoComplete="off" placeholder="name@example.com" /></label>
      <WhichBookings {...choices} />
      <FormStatus state={state} />
      <SubmitButton className="btn-primary" busy={pending} pendingText="Sending…">Ask them by email</SubmitButton>
    </form>
  );
}

export function ChangeBookingsForm({ id, scope, ...choices }: Choices & { id: string; scope: CopyScope }) {
  const [state, action, pending] = useActionState<CopyState, FormData>(changeBookings.bind(null, id), undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="mt-3 space-y-4 rounded-[12px] border border-line p-4">
      <WhichBookings {...choices} scope={scope} />
      <FormStatus state={state?.error ? state : undefined} />
      <SubmitButton className="btn-secondary btn-sm" busy={pending}>Save</SubmitButton>
    </form>
  );
}

export function AskAgainButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState<CopyState>(askColleagueAgain.bind(null, id), undefined);
  if (state?.ok) return <p role="status" className="text-sm font-semibold text-success">{state.ok}</p>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <SubmitButton className="btn-ghost btn-sm" busy={pending} pendingText="Sending…">Ask again</SubmitButton>
      {state?.error ? <span role="alert" className="text-sm text-alert">{state.error}</span> : null}
    </form>
  );
}
