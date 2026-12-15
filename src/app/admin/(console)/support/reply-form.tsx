"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { staffReply } from "./actions";

export function StaffReplyForm({ id, name }: { id: string; name: string }) {
  const [state, action] = useActionState(staffReply, undefined);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) form.current?.reset();
  }, [state]);
  return (
    <form ref={form} action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <label className="label">
        Reply to {name}
        <textarea name="body" className="field min-h-36" required maxLength={5000} />
        <span className="hint">Emailed from the CalBuz address and shown in their dashboard.</span>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="close" className="size-4 accent-brand" /> Close the request after sending
      </label>
      <SubmitButton className="btn-primary btn-sm">Send reply</SubmitButton>
      <FormStatus state={state} />
    </form>
  );
}
