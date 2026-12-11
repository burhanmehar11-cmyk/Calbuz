"use client";

import { useState, useTransition } from "react";
import { cancelBooking } from "./actions";

export function CancelButton({ token }: { token: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  if (!confirming) {
    return (
      <button type="button" className="btn-ghost btn-sm w-full text-alert hover:bg-alert/5" onClick={() => setConfirming(true)}>
        Cancel booking
      </button>
    );
  }
  return (
    <div className="rounded-[12px] border border-alert/30 bg-surface p-4 text-center">
      <p className="font-semibold">Cancel this booking?</p>
      <div className="mt-3 flex justify-center gap-2">
        <button type="button" className="btn-secondary btn-sm" onClick={() => setConfirming(false)} disabled={pending}>
          Keep it
        </button>
        <button
          type="button"
          className="btn-danger btn-sm"
          disabled={pending}
          onClick={() => start(() => cancelBooking(token))}
        >
          {pending ? "Cancelling…" : "Yes, cancel"}
        </button>
      </div>
    </div>
  );
}
