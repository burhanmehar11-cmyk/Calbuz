"use client";

import { useActionState } from "react";
import { connectApp } from "./actions";

type Field = { name: "url" | "token" | "listId"; label: string; placeholder: string; secret?: boolean };

/** Paste-a-URL-or-key form for Slack/Teams/Google Chat, HubSpot and Mailchimp. */
export function KeyedAppForm({ app, fields, label }: { app: "team_chat" | "hubspot" | "mailchimp"; fields: Field[]; label: string }) {
  const [state, action, pending] = useActionState(connectApp.bind(null, app), {} as { error?: string; ok?: string });
  return (
    <form action={action} className="mt-4 space-y-2" data-testid={`connect-${app}`}>
      {fields.map((f) => (
        <input
          key={f.name}
          name={f.name}
          aria-label={f.label}
          placeholder={f.placeholder}
          type={f.secret ? "password" : "text"}
          autoComplete="off"
          spellCheck={false}
          className="field"
          required
        />
      ))}
      <button className="btn-primary btn-sm" disabled={pending}>
        {pending ? "Checking…" : label}
      </button>
      {state.error ? (
        <p role="alert" className="text-sm text-alert">
          {state.error}
        </p>
      ) : null}
      {state.ok ? (
        <p role="status" className="text-sm font-semibold text-success">
          {state.ok}
        </p>
      ) : null}
    </form>
  );
}
