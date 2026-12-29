"use client";

import { useT } from "./lang";

/** What went wrong. The server writes it in English; on a client's page it shows in their language. */
export function FormError({ message }: { message?: string }) {
  const t = useT();
  if (!message) return null;
  return (
    <p role="alert" className="rounded-[10px] bg-alert/8 px-3.5 py-2.5 text-sm font-medium text-alert">
      {t.known(message)}
    </p>
  );
}
