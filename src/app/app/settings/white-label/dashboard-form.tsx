"use client";

import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import { saveDashboardBrand, type DomainState } from "./actions";

export function DashboardForm({ on }: { on: boolean }) {
  const [state, action, pending] = useActionState<DomainState, FormData>(saveDashboardBrand, undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="space-y-4">
      <label className="flex items-start gap-3 text-[15px] font-semibold">
        <input type="checkbox" name="on" defaultChecked={on} className="mt-0.5 size-5 accent-brand" />
        Show my brand in the dashboard instead of CalBuz&rsquo;s
      </label>
      <FormStatus state={state} />
      <SubmitButton busy={pending} className="btn-primary btn-sm">Save</SubmitButton>
    </form>
  );
}
