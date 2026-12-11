"use client";

import { useActionState } from "react";
import { addStaff } from "../../actions";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";

export function AddStaffForm() {
  const [state, action] = useActionState(addStaff, undefined);
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input className="field min-w-40 flex-1" name="name" required placeholder="Name" aria-label="Name" />
        <input className="field min-w-40 flex-1" name="phone" type="tel" placeholder="WhatsApp (optional)" aria-label="WhatsApp number" />
        <SubmitButton className="btn-secondary" pendingText="Adding…">Add person</SubmitButton>
      </div>
      <FormStatus state={state} />
    </form>
  );
}
