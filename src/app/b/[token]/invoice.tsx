"use client";

import { useT } from "@/components/lang";
import { useActionState } from "react";
import { FileText } from "lucide-react";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import type { BillTo } from "@/db/schema";
import { msg } from "@/lib/i18n";
import { MAX_BILL_NAME, MAX_DETAILS } from "@/lib/invoices";
import { askInvoice } from "./actions";

/** What the client can do: have it now, put their details on the one they have, or say who it will be for. */
export type InvoiceWay = "now" | "redo" | "later";

const WAYS: Record<InvoiceWay, { ask: string; about: string; send: string }> = {
  now: { ask: msg("Get my invoice"), about: msg("For yourself or your company. You can print it, or save it as a PDF."), send: msg("Get my invoice") },
  redo: { ask: msg("Add your company or address"), about: msg("You get a new invoice with your details on it, and this one is cancelled."), send: msg("Make my new invoice") },
  later: { ask: msg("Need an invoice?"), about: msg("Say who it’s for. It will be here once you’ve paid, or after your visit."), send: msg("Save") },
};

export function InvoiceCard({ token, invoice, way, buyer }: {
  token: string;
  invoice: { label: string; url: string } | null;
  way: InvoiceWay | null;
  buyer: BillTo;
}) {
  const t = useT();
  const [state, action, pending] = useActionState(askInvoice.bind(null, token), undefined);
  const { ask, about, send } = WAYS[way ?? "now"];
  return (
    <section className="card mt-6 space-y-3 p-5" data-testid="invoice-card">
      {invoice ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="flex min-w-0 flex-1 items-center gap-2 font-bold wrap-anywhere"><FileText size={18} className="shrink-0 text-brand" aria-hidden /> {t("Invoice {number}", { number: invoice.label })}</h2>
          <a href={invoice.url} className="btn-secondary btn-sm">{t("Open or print")}</a>
        </div>
      ) : null}
      <FormStatus state={state} />
      {way ? (
        // Closes again once something changed.
        <details key={`${way}${invoice?.label ?? ""}${buyer.details}`}>
          <summary className="cursor-pointer font-semibold text-brand">{t(ask)}</summary>
          <form action={action} onSubmit={keepFields(action)} className="mt-3 space-y-4">
            <p className="text-sm text-muted">{t(about)}</p>
            <div>
              <label className="label" htmlFor="invoice-name">{t("Your name or your company’s")}</label>
              <input className="field" id="invoice-name" name="name" required maxLength={MAX_BILL_NAME} defaultValue={buyer.name} />
            </div>
            <div>
              <label className="label" htmlFor="invoice-details">{t("Address and tax number")} {way === "redo" ? null : <span className="font-normal text-muted">{t("(optional)")}</span>}</label>
              <textarea className="field min-h-24" id="invoice-details" name="details" required={way === "redo"} maxLength={MAX_DETAILS} defaultValue={buyer.details} />
            </div>
            <SubmitButton busy={pending}>{t(send)}</SubmitButton>
          </form>
        </details>
      ) : null}
    </section>
  );
}
