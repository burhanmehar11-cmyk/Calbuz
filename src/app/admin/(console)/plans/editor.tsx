"use client";
import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { setPlan } from "./actions";

export function PlanEditor({ id, previous }: { id: string; previous: string }) {
  const [state, action] = useActionState(setPlan, undefined);
  return (
    <form action={action} className="mt-3 space-y-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="previous" value={previous} />
      <label className="label">
        New plan
        <select name="plan" className="field" required defaultValue="" key={previous}>
          <option value="" disabled>
            Select a plan
          </option>
          <option value="free" disabled={previous === "free"}>
            Free
          </option>
          <option value="starter" disabled={previous === "starter"}>
            Pro
          </option>
          <option value="business" disabled={previous === "business"}>
            Team
          </option>
        </select>
      </label>
      <label className="label">
        Reason for change
        <input
          name="reason"
          className="field"
          placeholder="Support case or reason"
          minLength={4}
          maxLength={200}
          required
        />
      </label>
      <p className="text-sm text-muted">
        Changes access immediately. No charge or refund. {previous === "trial" && "This ends the current trial. "}The
        change and reason will be recorded.
      </p>
      <SubmitButton className="btn-primary btn-sm">Save plan</SubmitButton>
      <FormStatus state={state} />
    </form>
  );
}
