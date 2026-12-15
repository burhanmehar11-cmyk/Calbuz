"use client";

import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { bookPollAction } from "../actions";

export function BookTimeButton({ pollId, optionId, label, best }: { pollId: string; optionId: string; label: string; best: boolean }) {
  const [state, action, pending] = useActionState(() => bookPollAction(pollId, optionId), undefined);
  return (
    <form action={action} className="space-y-2">
      <button className={`${best ? "btn-primary" : "btn-secondary"} btn-sm`} disabled={pending} aria-label={`Book ${label}`}>
        {pending ? "Booking…" : "Book this time"}
      </button>
      <FormStatus state={state} />
    </form>
  );
}
