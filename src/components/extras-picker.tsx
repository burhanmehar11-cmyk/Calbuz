"use client";

import { useT } from "@/components/lang";
import { useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import type { ServiceExtra } from "@/db/schema";
import { extraCost, type Chosen } from "@/lib/extras";

/** What a service offers on top, to add and count: for clients when they book, and at the front desk. */
export function ExtrasPicker({ extras, chosen, currency, onChange }: {
  extras: ServiceExtra[];
  chosen: Chosen;
  currency: string;
  onChange: (chosen: Chosen) => void;
}) {
  const t = useT();
  const [all, setAll] = useState(false);
  // A long list would push the calendar off a phone's screen.
  const shown = all || extras.length <= 4 ? extras : extras.filter((x, i) => i < 3 || chosen[x.id]);
  const set = (id: string, n: number) => onChange({ ...chosen, [id]: n });
  return (
    <>
      <ul className="divide-y divide-line rounded-[12px] border border-line bg-surface">
        {shown.map((x) => {
          const n = chosen[x.id] ?? 0;
          return (
            <li key={x.id} className="flex items-center gap-3 py-2.5 pe-2.5 ps-4" data-testid="extra">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold">{x.name}</span>
                <span className="block text-sm text-muted">{extraCost(x, currency, t)}{x.note ? <span className="block">{x.note}</span> : null}</span>
              </span>
              {n > 0 && x.max > 1 ? (
                <span className="flex shrink-0 items-center gap-1">
                  <button type="button" className="btn-secondary btn-sm px-2.5" onClick={() => set(x.id, n - 1)} aria-label={t("One less {name}", { name: x.name })}><Minus size={15} /></button>
                  <span className="w-7 text-center text-[15px] font-bold tabular-nums" aria-live="polite" data-testid="extra-count">{n}</span>
                  <button type="button" className="btn-secondary btn-sm px-2.5" disabled={n >= x.max} onClick={() => set(x.id, n + 1)} aria-label={t("One more {name}", { name: x.name })}><Plus size={15} /></button>
                </span>
              ) : n > 0 ? (
                <button type="button" className="btn btn-sm shrink-0 border-2 border-brand bg-tint text-brand" onClick={() => set(x.id, 0)}>
                  <Check size={15} aria-hidden /> {t("Added")}<span className="sr-only">{t(": {name}. Remove it", { name: x.name })}</span>
                </button>
              ) : (
                <button type="button" className="btn-secondary btn-sm shrink-0" onClick={() => set(x.id, 1)}>
                  <Plus size={15} aria-hidden /> {t("Add")}<span className="sr-only"> {x.name}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {shown.length < extras.length ? (
        <button type="button" className="btn-ghost btn-sm mt-1 -ms-3" onClick={() => setAll(true)}>{t("Show all {n} extras", { n: extras.length })}</button>
      ) : null}
    </>
  );
}
