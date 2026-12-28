"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { upgradeUrl } from "@/lib/access";
import { MAX_EXTRA_MINUTES, MAX_EXTRA_NAME, MAX_EXTRA_NOTE, MAX_EXTRAS, MAX_QUANTITY, newExtra, type ExtraInput } from "@/lib/extras";

/** Edits what clients can add to a service (Pro); posts it as JSON in "extras". */
export function ExtrasEditor({ items, onChange, symbol, group, pro }: {
  items: ExtraInput[];
  onChange: (items: ExtraInput[]) => void;
  symbol: string;
  /** Classes keep their length, so extras add no time. */
  group: boolean;
  pro: boolean;
}) {
  const update = (i: number, patch: Partial<ExtraInput>) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, by: number) => {
    const next = [...items];
    const [x] = next.splice(i, 1);
    next.splice(i + by, 0, x);
    onChange(next);
  };

  return (
    <section className="card space-y-4 p-5" data-testid="extras-editor">
      <div>
        <h2 className="font-bold">Extras{pro ? "" : <span className="font-normal text-muted"> · Pro</span>}</h2>
        <p className="text-sm text-muted">
          Things clients can add when they book, each with its own price{group ? "" : " and time"}. {group ? "Mat hire, a workbook, lunch." : "A treatment, an extra room, a longer session."}
        </p>
      </div>
      {!pro ? (
        <Link href={upgradeUrl()} className="inline-block text-sm font-semibold text-brand">Offer extras with Pro →</Link>
      ) : (
        <>
          <input type="hidden" name="extras" value={JSON.stringify(items)} />
          {items.map((x, i) => (
            <div key={x.id} className="space-y-3 rounded-[12px] border border-line p-4" data-testid="extra-row">
              <input
                className="field"
                aria-label={`Extra ${i + 1}`}
                placeholder="e.g. Deep conditioning"
                value={x.name}
                maxLength={MAX_EXTRA_NAME}
                onChange={(e) => update(i, { name: e.target.value })}
              />
              <div className={`grid gap-3 ${group ? "grid-cols-2" : "grid-cols-3"}`}>
                <label className="label mb-0">
                  Price ({symbol})
                  <input className="field mt-1" inputMode="decimal" placeholder="0" value={x.price} onChange={(e) => update(i, { price: e.target.value })} />
                </label>
                {group ? null : (
                  <label className="label mb-0">
                    Adds (min)
                    <input className="field mt-1" type="number" min={0} max={MAX_EXTRA_MINUTES} placeholder="0" value={x.minutes} onChange={(e) => update(i, { minutes: e.target.value })} />
                  </label>
                )}
                <label className="label mb-0">
                  Up to
                  <input className="field mt-1" type="number" min={1} max={MAX_QUANTITY} placeholder="1" value={x.max} onChange={(e) => update(i, { max: e.target.value })} />
                </label>
              </div>
              <input
                className="field"
                aria-label={`About extra ${i + 1}`}
                placeholder="A few words about it (optional)"
                value={x.note}
                maxLength={MAX_EXTRA_NOTE}
                onChange={(e) => update(i, { note: e.target.value })}
              />
              <div className="flex items-center justify-end gap-3">
                <button type="button" className="btn-ghost btn-sm btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move extra up"><ArrowUp size={16} /></button>
                <button type="button" className="btn-ghost btn-sm btn" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Move extra down"><ArrowDown size={16} /></button>
                <button type="button" className="btn-ghost btn-sm btn text-alert" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Remove extra"><Trash2 size={16} /></button>
              </div>
            </div>
          ))}
          {items.length ? <p className="hint">“Up to” is the most a client can add in one booking. Discount codes and member prices don’t change extras.</p> : null}
          {items.length < MAX_EXTRAS ? (
            <button type="button" className="btn-secondary btn-sm btn" onClick={() => onChange([...items, newExtra()])}>
              <Plus size={16} /> Add an extra
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}
