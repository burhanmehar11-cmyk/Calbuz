"use client";

import { useT } from "@/components/lang";
import { msg } from "@/lib/i18n";
import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import { vote } from "./actions";

export type VoteOption = { id: string; label: string; yes: number; maybe: number };

const CHOICES = [
  ["yes", msg("Yes")],
  ["maybe", msg("If needed")],
  ["no", msg("No")],
] as const;

export function VoteForm({ token, options }: { token: string; options: VoteOption[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(vote.bind(null, token), undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="space-y-4" data-testid="vote-form">
      <ul className="space-y-2">
        {options.map((o) => (
          <li key={o.id} className="rounded-xl border border-line p-3" data-testid="vote-option">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{o.label}</span>
              <span className="text-xs text-muted">
                {t("{yes} yes · {maybe} if needed", { yes: o.yes, maybe: o.maybe })}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label={o.label}>
              {CHOICES.map(([value, text]) => (
                <label key={value}>
                  <input type="radio" name={`o:${o.id}`} value={value} defaultChecked={value === "no"} className="peer sr-only" aria-label={`${t(text)}, ${o.label}`} />
                  <span className="block cursor-pointer rounded-lg border border-line py-2 text-center text-sm font-semibold peer-checked:border-brand peer-checked:bg-tint peer-checked:text-brand peer-focus-visible:outline">
                    {t(text)}
                  </span>
                </label>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="label">
          {t("Your name")}
          <input className="field" name="name" required maxLength={100} autoComplete="name" />
        </label>
        <label className="label">
          {t("Email")}
          <input className="field" name="email" type="email" required autoComplete="email" />
        </label>
      </div>
      <SubmitButton busy={pending}>{t("Send my answers")}</SubmitButton>
      <FormStatus state={state} />
    </form>
  );
}
