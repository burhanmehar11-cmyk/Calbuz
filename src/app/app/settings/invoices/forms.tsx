"use client";

import { useActionState, useState } from "react";
import { Plus } from "lucide-react";
import type { TaxSettings } from "@/db/schema";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import { MAX_BILL_NAME, MAX_DETAILS, MAX_INVOICE_NOTE, MAX_TAX_NUMBER, PAY_DAYS } from "@/lib/invoices";
import { formatMoney } from "@/lib/money";
import { MAX_TAX_NAME, MAX_TAXES, rateInput, readTax, taxText, withTax } from "@/lib/tax";
import { saveInvoices, saveTax } from "./actions";

const Optional = () => <span className="font-normal text-muted">(optional)</span>;

const MODES = [
  { id: "none", title: "No tax", about: "Clients pay your prices as they are." },
  { id: "included", title: "My prices include it", about: "Clients pay the price you set. We work out how much of it is tax." },
  { id: "added", title: "It comes on top", about: "Your page says so next to each price, and we add it when someone books." },
];

export function TaxForm({ tax, suggested, currency, example }: {
  tax: TaxSettings | null;
  /** What the tax is called in most of the business's country. */
  suggested: string;
  currency: string;
  example: { name: string; priceMinor: number };
}) {
  const [state, action, pending] = useActionState(saveTax, undefined);
  const [rows, setRows] = useState(Math.max(1, tax?.lines.length ?? 0));
  const [typed, setTyped] = useState(tax);
  const { total, tax: part } = withTax(example.priceMinor, typed);
  return (
    <form
      action={action}
      onSubmit={keepFields(action)}
      onChange={(e) => {
        const read = readTax(new FormData(e.currentTarget));
        setTyped("tax" in read ? read.tax : null);
      }}
      className="group space-y-5"
      data-testid="tax-form"
    >
      <fieldset>
        <legend className="sr-only">Tax on your prices</legend>
        <div className="grid gap-2 lg:grid-cols-3">
          {MODES.map((m) => (
            <label key={m.id} className="flex cursor-pointer items-start gap-3 rounded-[12px] border border-line p-4 has-checked:border-brand has-checked:bg-tint">
              <input type="radio" name="mode" value={m.id} defaultChecked={m.id === (tax ? (tax.included ? "included" : "added") : "none")} className="mt-1 size-4 shrink-0 accent-brand" />
              <span>
                <span className="block font-semibold">{m.title}</span>
                <span className="block text-sm text-muted">{m.about}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="space-y-3 group-has-[[value=none]:checked]:hidden">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex max-w-md gap-3">
            <label className="label mb-0 min-w-0 flex-1">
              {i ? `Tax ${i + 1}` : "What it’s called"}
              <input className="field mt-1.5" name="taxName" maxLength={MAX_TAX_NAME} autoComplete="off" defaultValue={tax?.lines[i]?.name ?? (i ? "" : suggested)} />
            </label>
            <label className="label mb-0 w-32">
              Rate
              <span className="relative mt-1.5 block">
                <input className="field pr-9" name="taxRate" inputMode="decimal" maxLength={10} autoComplete="off" defaultValue={tax?.lines[i] ? rateInput(tax.lines[i].rate) : ""} />
                <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 font-normal text-muted" aria-hidden>%</span>
              </span>
            </label>
          </div>
        ))}
        <p className="hint mb-0 max-w-2xl">Which rate you charge depends on your country and what you do. Please check it before you save.</p>
        {rows < MAX_TAXES ? (
          <button type="button" className="btn-ghost btn-sm -ml-3" onClick={() => setRows(rows + 1)}><Plus size={15} aria-hidden /> Add a second tax, like GST and QST</button>
        ) : null}
        {part?.lines.length ? (
          <p className="max-w-2xl rounded-[12px] bg-canvas p-4 text-[15px]" data-testid="tax-example">
            <strong>{example.name}</strong> at {formatMoney(example.priceMinor, currency)}: your client pays <strong>{formatMoney(total, currency)}</strong>, including {taxText(part, currency)}.
          </p>
        ) : null}
      </div>
      <FormStatus state={state} />
      <SubmitButton className="btn-primary" busy={pending}>Save</SubmitButton>
    </form>
  );
}

const daysText = (days: number) => (days ? `Within ${days} days` : "The day of the invoice");

export function InvoicesForm({ started, next, name, details, taxNumber, taxTitle, days, note, clients, auto }: {
  started: boolean;
  next: string;
  name: string;
  details: string;
  taxNumber: string;
  taxTitle: boolean;
  days: number | null;
  note: string;
  clients: boolean;
  auto: boolean;
}) {
  const [state, action, pending] = useActionState(saveInvoices, undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="space-y-5" data-testid="invoices-form">
      <input type="hidden" name="was" value={next} />
      <div className="grid max-w-3xl gap-x-5 gap-y-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="inv-name">Name on the invoice</label>
          <input id="inv-name" className="field" name="name" required maxLength={MAX_BILL_NAME} defaultValue={name} />
          <p className="hint">Your registered name, if it’s another one.</p>
        </div>
        <div>
          <label className="label" htmlFor="inv-number">Tax number <Optional /></label>
          <input id="inv-number" className="field" name="taxNumber" maxLength={MAX_TAX_NUMBER} autoComplete="off" defaultValue={taxNumber} />
          <p className="hint">Your VAT or GST number, if you have one.</p>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="inv-details">Address and contact details</label>
          <textarea id="inv-details" className="field min-h-24" name="details" maxLength={MAX_DETAILS} defaultValue={details} placeholder={"Street and number\nCity and postcode\nEmail or phone"} />
        </div>
        <div>
          <label className="label" htmlFor="inv-next">Number of your next invoice</label>
          {/* The number moves on with each invoice. */}
          <input key={next} id="inv-next" className="field" name="next" required maxLength={30} autoComplete="off" defaultValue={next} />
          <p className="hint">It has to end in digits. We count up from there.</p>
        </div>
        <div>
          <label className="label" htmlFor="inv-days">When should clients pay?</label>
          <select id="inv-days" className="field" name="days" defaultValue={days ?? ""}>
            <option value="">Don’t say</option>
            {PAY_DAYS.map((d) => <option key={d} value={d}>{daysText(d)}</option>)}
          </select>
          <p className="hint">Only shown when something is still to pay.</p>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="inv-note">A line at the end <Optional /></label>
          <textarea id="inv-note" className="field min-h-20" name="note" maxLength={MAX_INVOICE_NOTE} defaultValue={note} placeholder="For example: thank you for your visit!" />
        </div>
      </div>
      <fieldset className="max-w-2xl space-y-3">
        <legend className="sr-only">How invoices are made</legend>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="clients" defaultChecked={clients} className="mt-1 size-5 shrink-0 accent-brand" />
          <span><strong>Clients can get their own invoice</strong><span className="block text-sm text-muted">On the private page of their booking, once they’ve paid or their visit is over. They fill in their own company name and address.</span></span>
        </label>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="auto" defaultChecked={auto} className="mt-1 size-5 shrink-0 accent-brand" />
          <span><strong>Email an invoice when a booking is paid in full</strong><span className="block text-sm text-muted">It’s made and sent by itself, to clients who gave their email address.</span></span>
        </label>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="taxTitle" defaultChecked={taxTitle} className="mt-1 size-5 shrink-0 accent-brand" />
          <span><strong>Call it “Tax invoice” when there’s tax on it</strong><span className="block text-sm text-muted">Some countries ask for those words.</span></span>
        </label>
      </fieldset>
      <p className="text-sm text-muted">What has to be on an invoice differs from country to country. Please check your local rules.</p>
      <FormStatus state={state} />
      <SubmitButton className="btn-primary" busy={pending}>{started ? "Save" : "Set up invoices"}</SubmitButton>
    </form>
  );
}
