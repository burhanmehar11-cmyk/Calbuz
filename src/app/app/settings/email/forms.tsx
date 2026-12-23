"use client";
import { useActionState, useTransition } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { checkSender, saveSender, type SenderState } from "./actions";

export function SenderForm({ name, email }: { name: string; email: string }) {
  const [state, action] = useActionState<SenderState, FormData>(saveSender, undefined);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(() => action(fd)); }}
      data-testid="sender-form"
    >
      <label className="label">Sender name<input className="field" name="name" required maxLength={60} defaultValue={name} placeholder="Shophand Live" /></label>
      <label className="label">Email address<input className="field" name="email" type="email" required maxLength={200} defaultValue={email} placeholder="hello@yourdomain.com" /></label>
      <div className="sm:col-span-2 space-y-2">
        <FormStatus state={state} />
        <SubmitButton className="btn-primary btn-sm" busy={pending}>Save sender</SubmitButton>
      </div>
    </form>
  );
}

export function CheckSenderButton() {
  const [state, action] = useActionState<SenderState>(checkSender, undefined);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <button type="button" className="btn-secondary btn-sm" disabled={pending} onClick={() => start(() => action())}>
        {pending ? "Checking…" : "Check DNS records"}
      </button>
      <FormStatus state={state} />
    </div>
  );
}
