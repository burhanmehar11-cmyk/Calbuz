"use client";
import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { CopyButton } from "@/components/copy-button";
import { SubmitButton } from "@/components/submit-button";
import { staffAccess } from "./access";

export function Roles({ people, url }: { people: { id: string; name: string }[]; url: string }) {
  const [state, submit] = useActionState(staffAccess, undefined);
  return (
    <form action={submit} className="mt-6 space-y-3 border-t border-line pt-4">
      <h3 className="font-bold">Staff access</h3>
      <p className="text-sm text-muted">
        Members can view their next seven days. Front desk members can also see colleagues’ schedules. Both views are
        read-only. Send each member their own private code to redeem at {url}.
      </p>
      <div className="flex flex-wrap gap-2">
        <select className="field flex-1" name="person" aria-label="Staff member">
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select className="field flex-1" name="role" aria-label="Access level">
          <option value="personal">Personal schedule</option>
          <option value="desk">Front desk</option>
          <option value="revoke">Revoke access</option>
        </select>
        <SubmitButton className="btn-secondary btn-sm">Update access</SubmitButton>
      </div>
      <FormStatus state={state} />
      {state?.code && (
        <div className="flex flex-wrap items-center gap-2">
          <code className="break-all">{state.code}</code>
          <CopyButton text={state.code} />
        </div>
      )}
    </form>
  );
}
