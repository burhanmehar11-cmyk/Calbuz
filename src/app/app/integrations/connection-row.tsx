"use client";

import { useActionState, useState, useTransition } from "react";
import { AlertTriangle, CheckCircle2, Hourglass } from "lucide-react";
import { disconnect, saveConnection } from "./actions";

export interface ConnectionView {
  id: string;
  provider: string;
  accountLabel: string | null;
  staffId: string | null;
  checkConflicts: boolean;
  addEvents: boolean;
  broken: boolean;
  /** Stripe: the account still needs details on Stripe's side. */
  pending: boolean;
  lastError: string | null;
}

/** One connected account: status, whose calendar, the two switches, disconnect. */
export function ConnectionRow({
  conn,
  team,
  calendar,
  reconnectHref,
}: {
  conn: ConnectionView;
  team: { id: string; name: string }[];
  calendar: boolean;
  reconnectHref: string;
}) {
  const [state, action] = useActionState(saveConnection, undefined);
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="mt-3 rounded-[12px] border border-line bg-canvas p-3 text-sm" data-testid="connection">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 truncate font-semibold" title={conn.accountLabel ?? undefined}>
          {conn.accountLabel ?? "Connected account"}
        </p>
        {conn.broken ? (
          <span className="badge shrink-0 bg-alert/10 text-alert">
            <AlertTriangle size={11} /> Reconnect
          </span>
        ) : conn.pending ? (
          <span className="badge shrink-0 bg-accent/20 text-ink">
            <Hourglass size={11} /> Not ready
          </span>
        ) : (
          <span className="badge shrink-0 bg-success/10 text-success">
            <CheckCircle2 size={11} /> Connected
          </span>
        )}
      </div>
      {conn.broken ? (
        <p className="mt-1 text-muted">
          Access stopped working{conn.lastError ? ` (${conn.lastError})` : ""}.{" "}
          <a className="font-semibold text-brand" href={reconnectHref}>
            Connect again
          </a>
        </p>
      ) : conn.pending ? (
        <p className="mt-1 text-muted">
          Stripe needs a few more details before clients can pay.{" "}
          <a className="font-semibold text-brand" href={reconnectHref}>
            Finish Stripe setup
          </a>
        </p>
      ) : conn.lastError ? (
        <p className="mt-1 text-muted">Last try failed ({conn.lastError}). CalBuz tries again on its own.</p>
      ) : null}
      {calendar ? (
        <form action={action} className="mt-2 space-y-2">
          <input type="hidden" name="id" value={conn.id} />
          {team.length > 0 ? (
            <label className="block">
              <span className="text-muted">Whose calendar</span>
              <select name="staffId" defaultValue={conn.staffId ?? ""} className="field mt-1 py-1.5 text-sm">
                <option value="">Everyone (the whole business)</option>
                {team.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="flex items-center gap-2">
            <input type="checkbox" name="checkConflicts" defaultChecked={conn.checkConflicts} className="size-4 accent-brand" />
            Busy times block booking slots
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="addEvents" defaultChecked={conn.addEvents} className="size-4 accent-brand" />
            Add confirmed bookings to this calendar
          </label>
          <div className="flex items-center gap-2">
            <button type="submit" className="btn-secondary btn-sm">
              Save
            </button>
            {state?.ok ? <span className="text-success">{state.ok}</span> : null}
            {state?.error ? <span className="text-alert">{state.error}</span> : null}
          </div>
        </form>
      ) : null}
      <div className="mt-2">
        {confirm ? (
          <span className="flex flex-wrap items-center gap-2">
            <span>Disconnect this account?</span>
            <button type="button" className="btn-danger btn-sm" disabled={pending} onClick={() => start(() => disconnect(conn.id))}>
              {pending ? "Disconnecting…" : "Disconnect"}
            </button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setConfirm(false)}>
              Keep
            </button>
          </span>
        ) : (
          <button type="button" className="btn-ghost btn-sm -ml-2 text-alert" onClick={() => setConfirm(true)}>
            Disconnect
          </button>
        )}
      </div>
    </div>
  );
}
