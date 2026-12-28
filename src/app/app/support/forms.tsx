"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import { openTicket, replyTicket } from "./actions";

export function NewTicketForm({ categories }: { categories: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState(openTicket, undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="space-y-4" data-testid="new-ticket">
      <label className="label">
        What&rsquo;s it about?
        <select name="category" className="field" defaultValue="question">
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <label className="label">
        Subject
        <input name="subject" className="field" required minLength={3} maxLength={140} placeholder="e.g. Clients can't see Saturday times" />
      </label>
      <label className="label">
        Message
        <textarea name="body" className="field min-h-36" required maxLength={5000} placeholder="Tell us what happened and what you expected. Links or booking codes help." />
      </label>
      <SubmitButton busy={pending} className="btn-primary">Send to CalBuz support</SubmitButton>
      <FormStatus state={state} />
    </form>
  );
}

export function ReplyForm({ id, label = "Send reply" }: { id: string; label?: string }) {
  const [state, action, pending] = useActionState(replyTicket, undefined);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) form.current?.reset();
  }, [state]);
  return (
    <form ref={form} action={action} onSubmit={keepFields(action)} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <label className="label">
        Add a reply
        <textarea name="body" className="field min-h-28" required maxLength={5000} />
      </label>
      <SubmitButton busy={pending} className="btn-primary btn-sm">{label}</SubmitButton>
      <FormStatus state={state} />
    </form>
  );
}
