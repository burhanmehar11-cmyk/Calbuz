"use client";

import { useActionState } from "react";
import { FormError } from "@/components/form-error";
import { SubmitButton } from "@/components/submit-button";
import type { MfaState } from "./actions";

export function CodeForm({
  action,
  label,
}: {
  action: (state: MfaState, fd: FormData) => Promise<MfaState>;
  label: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className="space-y-4">
      <FormError message={state?.error} />
      <div>
        <label className="label" htmlFor="code">6-digit code</label>
        <input
          id="code"
          name="code"
          className="field font-mono text-lg tracking-[0.3em]"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          required
          autoFocus
        />
      </div>
      <SubmitButton pendingText="Checking…">{label}</SubmitButton>
    </form>
  );
}
