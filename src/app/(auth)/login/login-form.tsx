"use client";

import { useActionState } from "react";
import { TRIAL_NEXT, trialAuthPath } from "@/lib/trial";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { login } from "../actions";
import { FormError } from "@/components/form-error";
import { SubmitButton } from "@/components/submit-button";

export function LoginForm() {
  const [state, action] = useActionState(login, undefined);
  const next = useSearchParams().get("next") ?? "";
  return (
    <form action={action} className="space-y-4">
      <FormError message={state?.error} />
      <input type="hidden" name="next" value={next} />
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input className="field" id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.fields?.email} />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input className="field" id="password" name="password" type="password" autoComplete="current-password" required />
        <p className="mt-2 text-right text-sm">
          <Link href="/forgot-password" className="font-semibold text-brand">Forgot password?</Link>
        </p>
      </div>
      <SubmitButton pendingText="Logging in…">{next === TRIAL_NEXT ? "Log in and try Pro" : "Log in"}</SubmitButton>
      <p className="pt-2 text-center text-sm text-muted">
        New to CalBuz? <Link href={next === TRIAL_NEXT ? trialAuthPath("signup") : "/signup"} className="font-bold text-brand">Create an account</Link>
      </p>
    </form>
  );
}
