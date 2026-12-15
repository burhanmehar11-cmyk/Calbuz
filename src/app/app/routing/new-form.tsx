"use client";

import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { createRoutingForm } from "./actions";

export function NewRoutingForm() {
  const [state, action, pending] = useActionState(createRoutingForm, undefined);
  return (
    <form action={action} className="space-y-3">
      <label className="label block">
        Title
        <input className="field mt-1.5" name="title" maxLength={120} required placeholder="Find the right session" />
      </label>
      <p className="text-sm text-muted">We start you with name, email and one question that sends each answer to a service. Change anything after.</p>
      <button className="btn-primary btn-sm" disabled={pending}>
        {pending ? "Creating…" : "Create form"}
      </button>
      <FormStatus state={state} />
    </form>
  );
}
