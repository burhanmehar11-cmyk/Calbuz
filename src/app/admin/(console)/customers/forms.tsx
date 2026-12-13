"use client";

import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { addSupportNote } from "./actions";

export function NoteForm({ businessId }: { businessId: string }) {
  const [state, action] = useActionState(addSupportNote, undefined);
  return (
    <form action={action} className="space-y-2">
      <FormStatus state={state} />
      <input type="hidden" name="businessId" value={businessId} />
      <label className="label" htmlFor="note-body">Internal note (staff only)</label>
      <textarea id="note-body" name="body" rows={3} className="field" maxLength={2000} required />
      <SubmitButton pendingText="Saving…">Add note</SubmitButton>
    </form>
  );
}
