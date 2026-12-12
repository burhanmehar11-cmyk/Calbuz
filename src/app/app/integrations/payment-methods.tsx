"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { addPaymentMethod } from "./actions";

export interface KindOption {
  kind: string;
  name: string;
  valueLabel: string;
  placeholder: string;
  label?: { label: string; placeholder: string };
  accountName: boolean;
}

/** Adds one of the business's own ways to get paid. The fields follow the kind chosen. */
export function AddPaymentMethod({ kinds, full }: { kinds: KindOption[]; full: boolean }) {
  const [state, setState] = useState<{ error?: string; ok?: string }>();
  const [saving, start] = useTransition();
  const [kind, setKind] = useState(kinds[0]?.kind ?? "");
  const [open, setOpen] = useState(false);
  const k = kinds.find((x) => x.kind === kind) ?? kinds[0];
  if (full) return <p className="mt-4 text-sm text-muted">You’ve added the most ways to pay. Remove one to add another.</p>;
  if (!open)
    return (
      <>
        {state?.ok ? (
          <p role="status" className="mt-3 text-sm font-semibold text-success">
            {state.ok}
          </p>
        ) : null}
        <button
          type="button"
          className="btn-primary btn-sm mt-4"
          onClick={() => {
            setState(undefined);
            setOpen(true);
          }}
          data-testid="add-method"
        >
          <Plus size={15} /> Add a way to pay
        </button>
      </>
    );
  return (
    <form
      // onSubmit, not action: a form action clears the fields, and they should stay when there's an error.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          const r = await addPaymentMethod(undefined, fd);
          setState(r);
          if (r.ok) setOpen(false);
        });
      }}
      className="mt-4 space-y-3 rounded-[12px] border border-line bg-canvas p-4"
      data-testid="method-form"
    >
      <div>
        <label className="label" htmlFor="pm-kind">
          How clients pay
        </label>
        <select id="pm-kind" name="kind" className="field" value={kind} onChange={(e) => setKind(e.target.value)}>
          {kinds.map((x) => (
            <option key={x.kind} value={x.kind}>
              {x.name}
            </option>
          ))}
        </select>
      </div>
      {k.label ? (
        <div>
          <label className="label" htmlFor="pm-label">
            {k.label.label}
          </label>
          <input id="pm-label" name="label" className="field" maxLength={40} required placeholder={k.label.placeholder} />
        </div>
      ) : null}
      <div>
        <label className="label" htmlFor="pm-value">
          {k.valueLabel}
        </label>
        <input id="pm-value" name="value" className="field" maxLength={200} required placeholder={k.placeholder} autoComplete="off" />
      </div>
      {k.accountName ? (
        <div>
          <label className="label" htmlFor="pm-name">
            Name on the account
          </label>
          <input id="pm-name" name="accountName" className="field" maxLength={80} required placeholder="As clients will see it in their app" />
        </div>
      ) : null}
      {k.kind === "stripe_link" ? (
        <p className="hint">
          Make one in your Stripe Dashboard under Payment Links, with “Let customers choose what to pay” on, so it works for any
          amount.
        </p>
      ) : null}
      {state?.error ? (
        <p role="alert" className="text-sm text-alert">
          {state.error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button type="submit" className="btn-primary btn-sm" disabled={saving}>
          {saving ? "Adding…" : "Add"}
        </button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
