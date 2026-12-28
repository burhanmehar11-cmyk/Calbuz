"use client";

import { useActionState } from "react";
import { confirmSignup, resendSignupCode } from "@/app/(auth)/actions";
import { FormError } from "@/components/form-error";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";

export function ConfirmForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(confirmSignup, undefined);
  const [sent, resend, sending] = useActionState(resendSignupCode, undefined);
  return (
    <div className="space-y-6">
      <p className="mt-1 text-center text-muted">
        We&rsquo;ve sent a 6-digit code to <strong className="font-semibold wrap-anywhere text-ink">{email}</strong>. Type it here to finish creating your account.
      </p>
      <form action={action} onSubmit={keepFields(action)} className="space-y-4">
        <FormError message={state?.error} />
        <div>
          <label className="label" htmlFor="code">Code</label>
          <input
            className="field text-center font-mono text-2xl tracking-[0.3em]"
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={20}
            required
            autoFocus
          />
        </div>
        <SubmitButton pendingText="Checking…" busy={pending}>Create account</SubmitButton>
      </form>
      <div className="space-y-3 border-t border-line pt-5 text-sm">
        <FormStatus state={sent} />
        <form action={resend} className="text-muted">
          Nothing there? Look in your spam folder, or{" "}
          <SubmitButton className="font-semibold text-brand hover:underline" pendingText="sending…" busy={sending}>send a new code</SubmitButton>.
        </form>
        <details>
          <summary className="cursor-pointer font-semibold text-brand">Wrong address?</summary>
          <form action={resend} className="mt-3 flex gap-2">
            <input className="field" name="email" type="email" autoComplete="email" aria-label="Your email address" defaultValue={sent?.email ?? email} key={email} required />
            <SubmitButton className="btn-secondary shrink-0" pendingText="Sending…" busy={sending}>Send code</SubmitButton>
          </form>
        </details>
      </div>
    </div>
  );
}
