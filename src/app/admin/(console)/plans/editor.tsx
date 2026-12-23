"use client";
import { useActionState, useState } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { setPlan } from "./actions";

export function PlanEditor({ id, previous }: { id: string; previous: string }) {
  const [state, action] = useActionState(setPlan, undefined);
  const [choice, setChoice] = useState("");
  return (
    <form action={action} className="mt-3 space-y-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="previous" value={previous} />
      <label className="label">
        New plan
        <select name="plan" className="field" required defaultValue="" key={previous} onChange={(e) => setChoice(e.target.value)}>
          <option value="" disabled>
            Select a plan
          </option>
          <option value="free" disabled={previous === "free"}>
            Free
          </option>
          <option value="starter" disabled={previous === "starter"}>
            Pro, free for life
          </option>
          <option value="business" disabled={previous === "business"}>
            Team, free for life
          </option>
          <option value="pro_days" disabled={previous === "business"}>
            Pro, free for a set time, then Free
          </option>
        </select>
      </label>
      {choice === "pro_days" ? (
        <label className="label">
          Days of free Pro
          <input name="days" type="number" className="field" min={1} max={365} defaultValue={30} required />
          <span className="mt-1 block text-sm font-normal text-muted">
            Returns to Free automatically after this, unless they subscribe and pay. Their billing page shows the end date.
          </span>
        </label>
      ) : choice === "starter" || choice === "business" ? (
        <p className="text-sm text-muted" data-testid="lifetime-note">
          No payment and no end date: the workspace keeps this plan, with every future update, until you change it here. Their
          billing page says it is free for life.
        </p>
      ) : null}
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
