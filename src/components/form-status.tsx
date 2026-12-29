"use client";

import { FormError } from "./form-error";
import { useT } from "./lang";

export function FormStatus({ state }: { state?: { error?: string; ok?: string } }) {
  const t = useT();
  if (state?.error) return <FormError message={state.error} />;
  if (state?.ok)
    return (
      <p role="status" className="rounded-[10px] bg-success/10 px-3.5 py-2.5 text-sm font-medium text-success">
        {t.known(state.ok)}
      </p>
    );
  return null;
}
