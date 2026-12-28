"use client";

import { useActionState } from "react";
import { setNewPassword } from "@/app/(auth)/actions";
import { FormError } from "@/components/form-error";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";

export function ResetForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(setNewPassword, undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="space-y-4">
      <p className="mt-1 text-center text-muted">
        For <strong className="font-semibold wrap-anywhere text-ink">{email}</strong>
      </p>
      <FormError message={state?.error} />
      {/* Tells password managers whose password this is. */}
      <input type="text" name="username" autoComplete="username" defaultValue={email} readOnly hidden />
      <div>
        <label className="label" htmlFor="password">New password</label>
        <input className="field" id="password" name="password" type="password" autoComplete="new-password" minLength={8} required autoFocus />
        <p className="hint">At least 8 characters. Saving it logs you out on your other devices.</p>
      </div>
      <SubmitButton busy={pending}>Save and log in</SubmitButton>
    </form>
  );
}
