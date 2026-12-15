"use client";
import { useActionState, useState } from "react";
import { parseServices, type ImportedService } from "@/lib/import-services";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { importServices } from "./import-action";

export function ImportForm() {
  const [rows, setRows] = useState<ImportedService[]>([]);
  const [error, setError] = useState("");
  const [state, action] = useActionState(importServices, undefined);
  return (
    <details className="card my-5 p-4">
      <summary className="cursor-pointer font-bold">Import from Calendly or TidyCal</summary>
      <p className="my-3 text-sm text-muted">
        Choose event types in JSON or a CSV with name, duration (minutes) and description. Up to 100 rows. Imports
        become hidden one-on-one services. Set prices, locations, team members and questions before publishing.
        Appointments and clients stay in the original app.
      </p>
      <input
        className="field"
        type="file"
        accept=".csv,.json"
        aria-label="Service file"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          setRows([]);
          setError("");
          if (!file) return;
          if (file.size > 500000) return setError("Choose a file under 500 KB.");
          try {
            setRows(parseServices(await file.text()));
          } catch (err) {
            setError(err instanceof Error ? err.message : "Invalid file.");
          }
        }}
      />
      {error && (
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
      )}
      {rows.length > 0 && (
        <form action={action} className="mt-4 space-y-3">
          <input type="hidden" name="data" value={JSON.stringify(rows)} />
          <ul className="max-h-56 divide-y divide-line overflow-y-auto text-sm">
            {rows.map((row, i) => (
              <li key={i} className="py-2">
                <strong>{row.name}</strong> · {row.durationMinutes} min<p className="text-muted">{row.description}</p>
              </li>
            ))}
          </ul>
          <SubmitButton className="btn-secondary btn-sm">Import as hidden services</SubmitButton>
          <FormStatus state={state} />
        </form>
      )}
    </details>
  );
}
