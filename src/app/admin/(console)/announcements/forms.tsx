"use client";
import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { sendAnnouncement } from "./actions";

export function SendForm({ k, remaining, failed }: { k: string; remaining: number; failed: number }) {
  const [state, action] = useActionState(sendAnnouncement, undefined);
  const retry = remaining === 0 && failed > 0;
  return (
    <form action={action} className="space-y-3" id="send-announcement">
      <input type="hidden" name="key" value={k} />
      {retry ? <input type="hidden" name="retry" value="1" /> : null}
      <label className="flex gap-2 text-sm">
        <input className="accent-brand" required name="confirm" type="checkbox" />
        I checked the preview. Each account gets it once.
      </label>
      {remaining === 0 && !retry ? (
        <p className="text-sm font-bold text-success">Sent to everyone.</p>
      ) : (
        <SubmitButton className="btn-primary btn-sm" pendingText="Starting…">
          {retry ? `Retry ${failed} failed emails` : `Send to ${remaining} accounts`}
        </SubmitButton>
      )}
      <FormStatus state={state} />
    </form>
  );
}
