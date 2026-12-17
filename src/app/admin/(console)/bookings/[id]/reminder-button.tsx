"use client";

import { useState, useTransition } from "react";
import { FormStatus } from "@/components/form-status";
import { sendWhatsappReminder, type ReminderState } from "./actions";

/** Sends the appointment reminder template to the client now, after a confirm. */
export function WhatsappReminderButton({ bookingId, code, disabledReason }: { bookingId: string; code: number | string; disabledReason?: string | null }) {
  const [state, setState] = useState<ReminderState>(undefined);
  const [pending, startTransition] = useTransition();
  return (
    <div className="space-y-2">
      <button
        type="button"
        className="btn-whatsapp btn-sm"
        disabled={pending || !!disabledReason}
        onClick={() => {
          if (!window.confirm(`Send the WhatsApp reminder for booking #${code} to the client now?`)) return;
          startTransition(async () => setState(await sendWhatsappReminder(bookingId)));
        }}
      >
        {pending ? "Sending…" : "Send WhatsApp reminder now"}
      </button>
      {disabledReason ? <p className="text-[13px] text-muted">{disabledReason}</p> : null}
      <FormStatus state={state} />
    </div>
  );
}
