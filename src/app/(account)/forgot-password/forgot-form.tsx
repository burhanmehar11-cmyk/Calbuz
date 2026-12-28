"use client";

import Link from "next/link";
import { useActionState } from "react";
import { forgotPassword } from "@/app/(auth)/actions";
import { FormError } from "@/components/form-error";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import { RESET_MINUTES } from "@/lib/reset-minutes";

export function ForgotForm() {
  const [state, action, pending] = useActionState(forgotPassword, undefined);
  return (
    <div className="space-y-5">
      {state?.sent ? (
        <div role="status" className="mt-4 rounded-[12px] bg-tint p-4 text-[15px]">
          <p className="font-semibold">Check your email</p>
          <p className="mt-1 text-muted">
            If <span className="font-semibold wrap-anywhere text-ink">{state.sent}</span> has a CalBuz account, a link to set a new password is on its way. It works for {RESET_MINUTES} minutes.
          </p>
          <p className="mt-2 text-muted">Nothing there? Look in your spam folder, or try another address you may have used.</p>
        </div>
      ) : (
        <p className="mt-1 text-center text-muted">Type your email address and we&rsquo;ll send you a link to set a new one.</p>
      )}
      <form action={action} onSubmit={keepFields(action)} className="space-y-4">
        <FormError message={state?.error} />
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="field" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <SubmitButton className={state?.sent ? "btn-secondary w-full" : undefined} pendingText="Sending…" busy={pending}>
          {state?.sent ? "Send again" : "Send me a link"}
        </SubmitButton>
      </form>
      <p className="text-center text-sm">
        <Link href="/login" className="font-bold text-brand">Back to log in</Link>
      </p>
    </div>
  );
}
