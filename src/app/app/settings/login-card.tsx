"use client";

import { useActionState } from "react";
import { KeyRound } from "lucide-react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { emailMyPasswordLink } from "./login-actions";

export function LoginCard({ email, password, google }: { email: string; password: boolean; google: boolean }) {
  const [state, action, pending] = useActionState(emailMyPasswordLink, undefined);
  return (
    <section className="card mt-6 p-5" data-testid="login-card">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-60 flex-1">
          <h2 className="font-bold">How you log in</h2>
          <p className="text-sm text-muted">
            <span className="font-semibold wrap-anywhere text-ink">{email}</span>, {password ? (google ? "with your password or Google" : "with your password") : "with Google"}. We&rsquo;ll email you a link to {password ? "change your password" : "add a password"}.
          </p>
        </div>
        <form action={action}>
          <SubmitButton className="btn-secondary btn-sm" pendingText="Sending…" busy={pending}>
            <KeyRound size={15} aria-hidden /> {password ? "Change password" : "Add a password"}
          </SubmitButton>
        </form>
      </div>
      {state ? <div className="mt-3"><FormStatus state={state} /></div> : null}
    </section>
  );
}
