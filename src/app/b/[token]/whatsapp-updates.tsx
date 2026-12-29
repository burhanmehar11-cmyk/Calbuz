"use client";

import { useT } from "@/components/lang";
import { useState, useTransition } from "react";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { setWhatsappUpdates } from "./actions";

/** The patient's own switch for the clinic's WhatsApp queue messages. */
export function WhatsappUpdates({ token, on }: { token: string; on: boolean }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="card mt-6 flex items-start gap-3 p-4" data-testid="whatsapp-updates">
      <WhatsAppIcon />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{on ? t("WhatsApp updates are on") : t("WhatsApp updates are off")}</p>
        <p className="text-sm text-muted">
          {on
            ? t("Your ticket, a heads-up about 15 minutes before your turn, and a follow-up. Reply STOP on WhatsApp any time.")
            : t("Get your ticket, a heads-up before your turn and a follow-up on WhatsApp.")}
        </p>
        {error ? (
          <p className="mt-2 text-sm text-alert" role="alert">
            {t.known(error)}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        className={on ? "btn-ghost btn-sm" : "btn-secondary btn-sm"}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await setWhatsappUpdates(token, !on);
            setError(r.error ?? null);
          })
        }
      >
        {pending ? t("Saving…") : on ? t("Turn off") : t("Turn on")}
      </button>
    </div>
  );
}
