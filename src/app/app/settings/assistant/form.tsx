"use client";

import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import { MAX_NOTES } from "@/lib/ai-plan";
import { saveAssistant } from "./actions";

export function AssistantForm({ on, notes }: { on: boolean; notes: string }) {
  const [state, action, pending] = useActionState(saveAssistant, undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="space-y-4" data-testid="assistant-form">
      <label className="flex items-start gap-3">
        <input type="checkbox" name="on" defaultChecked={on} className="mt-1 size-5 accent-brand" />
        <span>
          <span className="block font-semibold">Show the assistant on my booking page</span>
          <span className="text-sm text-muted">Clients see it above your services.</span>
        </span>
      </label>
      <div>
        <label className="label" htmlFor="notes">What else should it know? <span className="font-normal text-muted">(optional)</span></label>
        <textarea
          className="field min-h-32"
          id="notes"
          name="notes"
          defaultValue={notes}
          maxLength={MAX_NOTES}
          placeholder={"Parking is free behind the building.\nPlease come with dry hair for a colour.\nChildren are welcome."}
        />
        <p className="hint">It may repeat any of this to clients, so leave out anything private.</p>
      </div>
      <FormStatus state={state} />
      <SubmitButton className="btn-primary btn-sm" busy={pending}>Save</SubmitButton>
    </form>
  );
}
