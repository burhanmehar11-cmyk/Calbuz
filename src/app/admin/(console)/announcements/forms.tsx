"use client";
import { startTransition, useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { sendAnnouncement, sendAnnouncementDirect } from "./actions";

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

/** Send to addresses typed in by hand: each person gets their own email, never a CC. */
export function DirectSendForm({ k, max }: { k: string; max: number }) {
  const [state, action, pending] = useActionState(sendAnnouncementDirect, undefined);
  return (
    <form
      // Keep the list when something is wrong with it.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="space-y-3"
      data-testid="direct-send"
    >
      <input type="hidden" name="key" value={k} />
      <label className="label" htmlFor={`recipients-${k}`}>
        Email addresses
      </label>
      <textarea
        id={`recipients-${k}`}
        name="recipients"
        className="field min-h-28 font-mono text-sm"
        placeholder={"sara@example.com\nAli Khan <ali@example.com>"}
        required
      />
      <p className="hint">
        One per line or separated by commas, up to {max}. Each person gets their own email, so nobody sees the
        others. Add a name as <span className="font-mono">Name &lt;email&gt;</span> to greet them by name. People
        who unsubscribed from product news are skipped.
      </p>
      <SubmitButton className="btn-secondary btn-sm" pendingText="Sending…" busy={pending}>
        Email these addresses
      </SubmitButton>
      <FormStatus state={state} />
    </form>
  );
}
