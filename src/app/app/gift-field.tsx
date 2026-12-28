"use client";

import { useActionState, useState } from "react";
import { Gift } from "lucide-react";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import { payWithGiftCard } from "./actions";

/** "Use a gift card" on a booking: the client shows the card, or reads its code out on the phone. */
export function GiftField({ bookingId }: { bookingId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(payWithGiftCard.bind(null, bookingId), undefined);
  if (!open)
    return (
      <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(true)}>
        <Gift size={15} /> Use a gift card
      </button>
    );
  return (
    <form action={action} onSubmit={keepFields(action)} className="basis-full space-y-2" data-testid="gift-use">
      <div className="flex max-w-md flex-wrap gap-2">
        <input
          className="field min-w-0 flex-1 basis-48 py-1.5 font-mono text-[15px] uppercase placeholder:normal-case"
          name="code"
          aria-label="Gift card code"
          placeholder="Code on the card"
          maxLength={40}
          autoComplete="off"
          spellCheck={false}
          autoFocus
          required
        />
        <SubmitButton className="btn-primary btn-sm min-h-11" pendingText="Checking…" busy={pending}>Use it</SubmitButton>
        <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setOpen(false)}>Close</button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}
