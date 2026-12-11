"use client";

import { useActionState } from "react";
import { Eye } from "lucide-react";
import { FormError } from "@/components/form-error";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { addSupportNote, revealOwnerEmail } from "./actions";

export function RevealEmail({ userId, masked }: { userId: string; masked: string }) {
  const [state, action] = useActionState(revealOwnerEmail, undefined);
  if (state?.email) {
    return (
      <span className="font-mono text-[13px]" data-testid="revealed-email">
        {state.email}
      </span>
    );
  }
  return (
    <details className="inline-block text-right">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 font-mono text-[13px]">
        {masked}
        <span className="inline-flex items-center gap-1 rounded-[6px] bg-tint px-1.5 py-0.5 font-sans text-[11px] font-bold text-brand">
          <Eye size={11} aria-hidden /> Reveal
        </span>
      </summary>
      <form action={action} className="mt-2 w-72 space-y-2 text-left">
        <FormError message={state?.error} />
        <input type="hidden" name="userId" value={userId} />
        <label className="label" htmlFor="reveal-reason">Reason (recorded)</label>
        <input id="reveal-reason" name="reason" className="field" placeholder="Case 184: owner asked for help" required minLength={8} />
        <SubmitButton pendingText="Revealing…">Reveal email</SubmitButton>
      </form>
    </details>
  );
}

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
