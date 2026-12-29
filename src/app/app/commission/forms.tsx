"use client";

import { useActionState, useState } from "react";
import { Plus, X } from "lucide-react";
import type { CommissionRate, CommissionSettings, CommissionTerms } from "@/db/schema";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import { minorToInput } from "@/lib/money";
import { rateInput } from "@/lib/tax";
import { saveCommission, saveCommissionSettings } from "./actions";

type Service = { id: string; name: string };
type Kind = CommissionRate["kind"];

const KINDS: { id: Kind; label: string; short: string }[] = [
  { id: "percent", label: "A percentage of the price", short: "Percentage" },
  { id: "fixed", label: "An amount for each visit", short: "Amount a visit" },
  { id: "none", label: "No commission", short: "Nothing" },
];

const typed = (rate: CommissionRate, currency: string) => (!rate.value ? "" : rate.kind === "percent" ? rateInput(rate.value) : minorToInput(rate.value, currency));

/** A number with its sign: "40 %", "£ 10". */
function Value({ kind, symbol, name, label, defaultValue }: { kind: Kind; symbol: string; name: string; label: string; defaultValue: string }) {
  if (kind === "none") return <input type="hidden" name={name} value="" />;
  return (
    <span className="flex items-center gap-2">
      {kind === "fixed" ? <span className="text-muted" aria-hidden>{symbol}</span> : null}
      <input className="field w-28" name={name} aria-label={label} inputMode="decimal" maxLength={15} autoComplete="off" defaultValue={defaultValue} />
      {kind === "percent" ? <span className="text-muted" aria-hidden>%</span> : null}
    </span>
  );
}

function ServiceRate({ row, services, currency, symbol, onRemove }: { row: { id: string; rate: CommissionRate }; services: Service[]; currency: string; symbol: string; onRemove: () => void }) {
  const [kind, setKind] = useState(row.rate.kind);
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="service-rate">
      <select className="field w-auto min-w-0 flex-1 basis-44" name="service" aria-label="Service" defaultValue={row.id}>
        <option value="">Choose a service</option>
        {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <select className="field w-auto" name="serviceKind" aria-label="How it’s counted" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
        {KINDS.map((k) => <option key={k.id} value={k.id}>{k.short}</option>)}
      </select>
      <Value key={kind} kind={kind} symbol={symbol} name="serviceValue" label="Its rate" defaultValue={kind === row.rate.kind ? typed(row.rate, currency) : ""} />
      <button type="button" className="btn-ghost btn-sm px-2" onClick={onRemove} aria-label="Remove this service"><X size={16} /></button>
    </div>
  );
}

export function CommissionForm({ person, terms, fromDay, services, currency, symbol }: {
  person: { id: string; name: string };
  terms: CommissionTerms | null;
  /** The day to start with. */
  fromDay: string;
  services: Service[];
  currency: string;
  symbol: string;
}) {
  const [state, action, pending] = useActionState(saveCommission.bind(null, person.id), undefined);
  const first: CommissionRate = terms?.rate ?? { kind: "percent", value: 0 };
  const [kind, setKind] = useState(first.kind);
  const [rows, setRows] = useState(() => (terms?.services ?? []).filter((s) => services.some((x) => x.id === s.id)).map((s, key) => ({ ...s, key })));
  const [next, setNext] = useState(rows.length);
  return (
    <form action={action} onSubmit={keepFields(action)} className="mt-3 max-w-2xl space-y-5 rounded-[12px] border border-line p-4" data-testid="commission-form">
      <fieldset>
        <legend className="label">What {person.name} earns</legend>
        <div className="flex flex-wrap items-center gap-2">
          <select className="field w-auto" name="kind" aria-label="How commission is counted" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
          <Value key={kind} kind={kind} symbol={symbol} name="value" label={kind === "percent" ? "Percentage" : "Amount"} defaultValue={kind === first.kind && terms ? typed(first, currency) : ""} />
        </div>
      </fieldset>
      {services.length ? (
        <fieldset className="space-y-2">
          <legend className="label">Services with a rate of their own <span className="font-normal text-muted">(optional)</span></legend>
          {rows.map((row) => (
            <ServiceRate key={row.key} row={row} services={services} currency={currency} symbol={symbol} onRemove={() => setRows(rows.filter((r) => r.key !== row.key))} />
          ))}
          {rows.length < services.length ? (
            <button type="button" className="btn-ghost btn-sm -ml-3" onClick={() => { setRows([...rows, { id: "", rate: { kind: "percent", value: 0 }, key: next }]); setNext(next + 1); }}>
              <Plus size={15} aria-hidden /> Add a service
            </button>
          ) : null}
        </fieldset>
      ) : null}
      <div>
        <label className="label" htmlFor={`from-${person.id}`}>Counts from</label>
        <input id={`from-${person.id}`} className="field w-auto" type="date" name="fromDay" required defaultValue={fromDay} />
        <p className="hint">{terms ? "Visits before this day keep the rate they had." : "Visits before this day earn no commission."}</p>
      </div>
      <FormStatus state={state} />
      <SubmitButton className="btn-primary btn-sm" busy={pending}>Save</SubmitButton>
    </form>
  );
}

export function CommissionSettingsForm({ settings }: { settings: CommissionSettings | null }) {
  const [state, action, pending] = useActionState(saveCommissionSettings, undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="space-y-4" data-testid="commission-settings">
      <label className="flex items-start gap-3">
        <input type="checkbox" name="paidOnly" defaultChecked={settings?.paidOnly} className="mt-1 size-5 shrink-0 accent-brand" />
        <span><strong>Count a visit only once it’s paid</strong><span className="block text-sm text-muted">Bookings with money still to come wait until you mark them as paid.</span></span>
      </label>
      <label className="flex items-start gap-3">
        <input type="checkbox" name="shown" defaultChecked={settings?.shown} className="mt-1 size-5 shrink-0 accent-brand" />
        <span><strong>Show people what they earn</strong><span className="block text-sm text-muted">Everyone with access to their schedule sees their own commission there, and nobody else’s.</span></span>
      </label>
      <FormStatus state={state} />
      <SubmitButton className="btn-secondary btn-sm" busy={pending}>Save</SubmitButton>
    </form>
  );
}
