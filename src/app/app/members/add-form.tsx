"use client";
import { useActionState, useTransition } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { addMember, type MemberState } from "./actions";

export function AddMemberForm() {
  const [state, action] = useActionState<MemberState, FormData>(addMember, undefined);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        start(async () => { await action(fd); form.reset(); });
      }}
      data-testid="add-member"
    >
      <label className="label">Name<input className="field" name="name" required maxLength={120} /></label>
      <label className="label">Email<input className="field" name="email" type="email" required maxLength={200} /></label>
      <SubmitButton className="btn-primary" busy={pending}>Add member</SubmitButton>
      <div className="sm:col-span-3"><FormStatus state={state} /></div>
    </form>
  );
}
