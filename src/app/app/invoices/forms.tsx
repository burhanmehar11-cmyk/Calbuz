"use client";

import { useActionState, useState } from "react";
import { FileText } from "lucide-react";
import type { BillTo } from "@/db/schema";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import { MAX_BILL_NAME, MAX_DETAILS, MAX_INVOICE_NOTE } from "@/lib/invoices";
import { createInvoice, redoInvoice, sendInvoiceTo } from "./actions";

const Optional = () => <span className="font-normal text-muted">(optional)</span>;

function InvoiceFields({ buyer, note }: { buyer: BillTo; note: string }) {
  return (
    <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-4">
        <label className="label mb-0 block">
          Who is it for?
          <input className="field mt-1.5" name="name" required maxLength={MAX_BILL_NAME} autoComplete="off" defaultValue={buyer.name} placeholder="Person or company" />
        </label>
        <label className="label mb-0 block">
          <span>A line at the end <Optional /></span>
          <textarea className="field mt-1.5 min-h-16" name="note" maxLength={MAX_INVOICE_NOTE} defaultValue={note} placeholder="Such as their order number" />
        </label>
      </div>
      <label className="label mb-0 flex flex-col">
        <span>Their address and tax number <Optional /></span>
        <textarea className="field mt-1.5 min-h-24 flex-1" name="details" maxLength={MAX_DETAILS} defaultValue={buyer.details} />
      </label>
    </div>
  );
}

/** "Invoice" on a booking card. Stays there once it's made, to say so. */
export function MakeInvoice({ bookingId, made, buyer, note, email, taxChoice }: {
  bookingId: string;
  made: boolean;
  buyer: BillTo;
  note: string;
  email: string | null;
  /** The booking is from before the tax was set up: "VAT", and what the client agreed to pay. */
  taxChoice: { names: string; total: string } | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(createInvoice.bind(null, bookingId), undefined);
  if (made) return state?.ok ? <div className="basis-full"><FormStatus state={state} /></div> : null;
  if (!open)
    return (
      <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(true)}>
        <FileText size={15} aria-hidden /> Invoice
      </button>
    );
  return (
    <form action={action} onSubmit={keepFields(action)} className="basis-full space-y-4 rounded-[12px] border border-line bg-surface p-4" data-testid="invoice-make">
      <InvoiceFields buyer={buyer} note={note} />
      {taxChoice ? (
        <fieldset className="space-y-1.5 text-[15px]">
          <legend className="label">This booking is from before you set up {taxChoice.names}</legend>
          <label className="flex items-center gap-2"><input type="radio" name="tax" value="with" defaultChecked className="size-4 accent-brand" /> It’s part of the {taxChoice.total}</label>
          <label className="flex items-center gap-2"><input type="radio" name="tax" value="none" className="size-4 accent-brand" /> No {taxChoice.names} on this invoice</label>
        </fieldset>
      ) : null}
      {email ? (
        <label className="flex items-center gap-2.5 text-[15px]">
          <input type="checkbox" name="send" defaultChecked className="size-4 shrink-0 accent-brand" />
          <span className="wrap-anywhere">Email it to {email}</span>
          <input type="hidden" name="email" value={email} />
        </label>
      ) : null}
      <FormStatus state={state} />
      <div className="flex gap-2">
        <SubmitButton className="btn-primary btn-sm" busy={pending} pendingText="Making it…">Make the invoice</SubmitButton>
        <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(false)}>Close</button>
      </div>
    </form>
  );
}

export function SendInvoiceForm({ id, email }: { id: string; email: string }) {
  const [state, action, pending] = useActionState(sendInvoiceTo.bind(null, id), undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="max-w-md space-y-2" data-testid="invoice-send">
      <label className="label mb-1.5 block" htmlFor={`inv-email-${id}`}>Email this invoice</label>
      <div className="flex gap-2">
        <input id={`inv-email-${id}`} className="field min-w-0 py-1.5 text-[15px]" name="email" type="email" maxLength={200} required defaultValue={email} />
        <SubmitButton className="btn-secondary btn-sm min-h-10" busy={pending} pendingText="Sending…">Send</SubmitButton>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

export function RedoInvoiceForm({ id, label, buyer, note }: { id: string; label: string; buyer: BillTo; note: string }) {
  const [state, action, pending] = useActionState(redoInvoice.bind(null, id), undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="mt-3 space-y-4" data-testid="invoice-redo">
      <p className="max-w-2xl text-sm text-muted">An invoice doesn’t change once it’s made. This cancels {label} and makes a new one with your next number.</p>
      <InvoiceFields buyer={buyer} note={note} />
      <FormStatus state={state} />
      <SubmitButton className="btn-secondary btn-sm" busy={pending} pendingText="Making it…">Cancel {label} and make a new one</SubmitButton>
    </form>
  );
}
