"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { DeskAction } from "@/server/queue";
import { deskAction } from "./actions";

/** Keeps the desk in step with other screens and patients' cancellations. */
export function AutoRefresh({ everyMs = 4_000 }: { everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, everyMs);
    const onShow = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [router, everyMs]);
  return null;
}

export function DeskButton({ action, className, children }: { action: DeskAction; className: string; children: React.ReactNode }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        className={className}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await deskAction(action);
            setError(r.error ?? null);
          })
        }
      >
        {children}
      </button>
      {error ? (
        <span role="alert" className="mt-1 max-w-56 text-right text-xs text-alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
