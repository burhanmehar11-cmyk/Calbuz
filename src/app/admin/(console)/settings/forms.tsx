"use client";
import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { saveStaff, saveNetworks } from "./actions";

export function StaffForm() {
  const [state, action] = useActionState(saveStaff, undefined);
  return (
    <form action={action} className="space-y-3">
      <label className="label">
        Staff account email
        <input type="email" name="email" required className="field" placeholder="name@example.com" />
      </label>
      <label className="label">
        Access level
        <select className="field" name="role" required defaultValue="">
          <option value="" disabled>
            Choose a role
          </option>
          <option value="analyst">Analyst · aggregate reports</option>
          <option value="operations">Operations · bookings and system health</option>
          <option value="support">Support · customer emails and booking support</option>
          <option value="finance">Finance · billing and activity</option>
          <option value="revoke">Revoke access</option>
        </select>
      </label>
      <label className="flex gap-2 text-sm">
        <input className="accent-brand" required type="checkbox" />I checked the account and access level.
      </label>
      <SubmitButton className="btn-primary btn-sm">Update staff access</SubmitButton>
      <FormStatus state={state} />
    </form>
  );
}
export function NetworkForm({ days, threshold }: { days: number; threshold: number }) {
  const [state, action] = useActionState(saveNetworks, undefined);
  return (
    <form action={action} className="space-y-3">
      <label className="label">
        Show addresses shared by at least
        <input
          className="field"
          type="number"
          required
          min="2"
          max="20"
          name="sharedThreshold"
          defaultValue={threshold}
        />
      </label>
      <label className="label">
        Keep sign-in IPs for
        <select className="field" name="retentionDays" defaultValue={days}>
          {[7, 14, 30].map((n) => (
            <option value={n} key={n}>
              {n} days
            </option>
          ))}
        </select>
      </label>
      <p className="text-sm text-muted">Reducing the retention period deletes older records when you save.</p>
      <SubmitButton className="btn-secondary btn-sm">Save network settings</SubmitButton>
      <FormStatus state={state} />
    </form>
  );
}
