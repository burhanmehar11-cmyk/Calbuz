"use client";

import { useT } from "@/components/lang";
import { useState, useTransition } from "react";
import { cancelBooking } from "./actions";

export function CancelButton({ token, note, gift }: {
  token: string;
  /** The business's policy, shown before the client confirms. */
  note?: string | null;
  /** What goes back on their gift card. */
  gift?: string | null;
}) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!confirming) {
    return (
      <button type="button" className="btn-ghost btn-sm w-full text-alert hover:bg-alert/5" onClick={() => setConfirming(true)} data-testid="cancel-booking">
        {t("Cancel booking")}
      </button>
    );
  }
  return (
    <div className="rounded-[12px] border border-alert/30 bg-surface p-4 text-center" data-testid="cancel-confirm">
      <p className="font-semibold">{t("Cancel this booking?")}</p>
      {gift ? <p className="mt-1 text-sm font-semibold">{gift}</p> : null}
      {note ? <p className="mt-1 text-sm text-muted">{note}</p> : null}
      <label className="mt-3 block text-start">
        <span className="label">
          {t("Reason")} <span className="font-normal text-muted">{t("(optional, shared with the business)")}</span>
        </span>
        <textarea className="field min-h-16" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} name="reason" />
      </label>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-alert">
          {t.known(error)}
        </p>
      ) : null}
      <div className="mt-3 flex justify-center gap-2">
        <button type="button" className="btn-secondary btn-sm" onClick={() => setConfirming(false)} disabled={pending}>
          {t("Keep it")}
        </button>
        <button
          type="button"
          className="btn-danger btn-sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await cancelBooking(token, reason);
              if (r.error) setError(r.error);
            })
          }
        >
          {pending ? t("Cancelling…") : t("Yes, cancel")}
        </button>
      </div>
    </div>
  );
}
