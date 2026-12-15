"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { TRIAL_NEXT, trialAuthPath } from "@/lib/trial";
import Link from "next/link";
import { signup } from "../actions";
import { FormError } from "@/components/form-error";
import { SubmitButton } from "@/components/submit-button";

export function SignupForm() {
  const trial = useSearchParams().get("next") === TRIAL_NEXT;
  const [state, action] = useActionState(signup, undefined);
  return (
    <form action={action} className="space-y-4">
      {trial && <input type="hidden" name="next" value={TRIAL_NEXT} />}
      <FormError message={state?.error} />
      <div>
        <label className="label" htmlFor="name">Your name</label>
        <input className="field" id="name" name="name" autoComplete="name" required defaultValue={state?.fields?.name} />
      </div>
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input className="field" id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.fields?.email} />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input className="field" id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
        <p className="hint">At least 8 characters.</p>
      </div>
      <SubmitButton pendingText="Creating account…">{trial ? "Create account and try Pro" : "Create account"}</SubmitButton>
      <p className="text-center text-xs text-muted">
        By creating an account you agree to our{" "}
        <Link href="/terms" className="font-semibold text-brand">Terms of service</Link>,{" "}
        <Link href="/privacy" className="font-semibold text-brand">Privacy policy</Link> and{" "}
        <Link href="/refunds" className="font-semibold text-brand">Refund policy</Link>.
      </p>
      <p className="pt-2 text-center text-sm text-muted">
        <Link href={trial ? trialAuthPath("login") : "/login"} className="font-bold text-brand">Already have an account?</Link>
      </p>
    </form>
  );
}
