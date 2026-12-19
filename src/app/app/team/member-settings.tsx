"use client";
import { startTransition, useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { CopyButton } from "@/components/copy-button";
import { SubmitButton } from "@/components/submit-button";
import { saveStaffSettings } from "./access";

export function MemberSettings({
  person,
  linkBase,
}: {
  person: { id: string; name: string; priority: number; maxPerDay: number | null; slug: string | null };
  /** The business page, like https://calbuz.com/acme/with/ */
  linkBase: string;
}) {
  const [state, submit, saving] = useActionState(saveStaffSettings, undefined);
  const link = person.slug ? `${linkBase}${person.slug}` : null;
  return (
    <details className="mt-2" data-testid={`member-${person.slug ?? person.id}`}>
      <summary className="cursor-pointer text-sm font-semibold text-brand">Booking settings and link</summary>
      {link && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Personal link:</span>
          <a className="break-all font-semibold text-brand" href={link} target="_blank" rel="noreferrer" data-testid="member-link">
            {link}
          </a>
          <CopyButton text={link} />
        </div>
      )}
      <form
        // No automatic reset: an error keeps what was typed.
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => submit(fd));
        }}
        className="mt-3 grid gap-3 sm:grid-cols-3"
      >
        <input type="hidden" name="id" value={person.id} />
        <label className="label">
          Round robin priority
          <select className="field" name="priority" defaultValue={String(person.priority)}>
            <option value="2">High: first in line</option>
            <option value="1">Normal</option>
            <option value="0">Low: only when others are busy</option>
          </select>
        </label>
        <label className="label">
          Most bookings a day
          <input className="field" name="maxPerDay" type="number" min={1} max={200} defaultValue={person.maxPerDay ?? ""} placeholder="No limit" />
        </label>
        <label className="label">
          Link name
          <input className="field" name="slug" defaultValue={person.slug ?? ""} maxLength={40} required pattern={"[a-zA-Z0-9\\-]+"} />
        </label>
        <div className="sm:col-span-3 flex flex-wrap items-center gap-3">
          <SubmitButton className="btn-secondary btn-sm" busy={saving}>Save {person.name}</SubmitButton>
          <FormStatus state={state} />
        </div>
      </form>
    </details>
  );
}
