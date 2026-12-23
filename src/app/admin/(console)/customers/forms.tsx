"use client";

import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { addSupportNote, moderateWorkspace, setStaffLimit } from "./actions";

export function NoteForm({ businessId }: { businessId: string }) {
  const [state, action] = useActionState(addSupportNote, undefined);
  return (
    <form action={action} className="space-y-2">
      <FormStatus state={state} />
      <input type="hidden" name="businessId" value={businessId} />
      <label className="label" htmlFor="note-body">Internal note (staff only)</label>
      <textarea id="note-body" name="body" rows={3} className="field" maxLength={2000} required />
      <SubmitButton pendingText="Saving…">Add note</SubmitButton>
    </form>
  );
}

export function AccessForm({ id, slug, suspended }: { id: string; slug: string; suspended: boolean }) {
  const [state, action] = useActionState(moderateWorkspace, undefined);
  const label = suspended ? "Restore workspace" : "Suspend workspace";
  return (
    <details className="mb-4 rounded-xl border border-line bg-surface px-4 py-3">
      <summary className={`cursor-pointer font-bold ${suspended ? "text-brand" : "text-alert"}`}>{label}</summary>
      <form action={action} className="mt-3 max-w-2xl space-y-3 text-sm">
        <p>{suspended
          ? "The booking page and sign-in will reopen. The trial and skipped messages will stay closed."
          : "This takes the booking page offline, signs out the owner, blocks workspace messages and ends any active trial. Existing appointments and paid subscriptions remain in place."}</p>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="action" value={suspended ? "restore" : "suspend"} />
        <label className="block font-semibold">Internal reason
          <textarea name="reason" className="field mt-1" required minLength={5} maxLength={500} rows={2} />
        </label>
        <label className="flex items-center gap-2"><input name="confirm" type="checkbox" required value="yes" />
          Confirm {suspended ? "restoration" : "suspension"} of /{slug}
        </label>
        <FormStatus state={state} />
        <SubmitButton className={suspended ? "btn-primary" : "btn bg-alert text-white"} pendingText="Updating…">{label}</SubmitButton>
      </form>
    </details>
  );
}

export function StaffLimitForm({ id, limit, standard }: { id: string; limit: number | null; standard: number }) {
  const [state, action] = useActionState(setStaffLimit, undefined);
  return (
    <form action={action} className="mt-4 space-y-2 border-t border-line pt-4" data-testid="staff-limit-form">
      <input type="hidden" name="id" value={id} />
      <label className="label" htmlFor="staff-limit">Active staff limit</label>
      <input id="staff-limit" name="limit" type="number" min={1} max={200} className="field" defaultValue={limit ?? ""} placeholder={`Standard: ${standard}`} />
      <label className="label" htmlFor="staff-limit-reason">Reason</label>
      <input id="staff-limit-reason" name="limitReason" className="field" minLength={4} maxLength={200} required />
      <FormStatus state={state} />
      <SubmitButton className="btn-secondary btn-sm" pendingText="Saving…">Save staff limit</SubmitButton>
    </form>
  );
}
