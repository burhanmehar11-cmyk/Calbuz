"use client";

import { useActionState } from "react";
import { FormError } from "@/components/form-error";
import { SubmitButton } from "@/components/submit-button";
import { claimOwner } from "./actions";

export function ClaimForm() {
  const [state, action] = useActionState(claimOwner, undefined);
  return (
    <form action={action} className="space-y-4">
      <FormError message={state?.error} />
      <div>
        <label className="label" htmlFor="token">Setup token</label>
        <input id="token" name="token" type="password" className="field font-mono" autoComplete="off" required />
      </div>
      <SubmitButton pendingText="Checking…">Claim owner access</SubmitButton>
    </form>
  );
}
