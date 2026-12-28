import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { Download, ExternalLink, FileText } from "lucide-react";
import { ConfirmButton } from "@/components/confirm-button";
import { CopyButton } from "@/components/copy-button";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import type { Business } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { PERIODS, type InvoiceState } from "@/lib/invoices";
import { formatMoney } from "@/lib/money";
import { taxText } from "@/lib/tax";
import { formatDate, formatDay } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { hasInvoices, INVOICE_VIEWS, invoicesFor, invoiceUrl, SHOWN, type InvoiceView } from "@/server/invoices";
import { loadTemplates, messageLink, type SavedTemplates } from "@/server/messages";
import { cancelInvoice } from "./actions";
import { RedoInvoiceForm, SendInvoiceForm } from "./forms";

export const metadata: Metadata = { title: "Invoices" };

const VIEW_LABEL: Record<InvoiceView, string> = { all: "All", open: "To pay", paid: "Paid", cancelled: "Cancelled" };

const STATE: Record<InvoiceState, { label: string; look: string }> = {
  paid: { label: "Paid", look: "bg-success/10 text-success" },
  part: { label: "Partly paid", look: "bg-accent/20 text-ink" },
  open: { label: "To pay", look: "bg-accent/20 text-ink" },
  overdue: { label: "Overdue", look: "bg-alert/10 text-alert" },
  off: { label: "Booking cancelled", look: "bg-line text-ink" },
  void: { label: "Cancelled", look: "bg-line text-ink" },
};

type Row = Awaited<ReturnType<typeof invoicesFor>>["rows"][number];

async function Invoices({ searchParams }: { searchParams: PageProps<"/app/invoices">["searchParams"] }) {
  const { business } = await requireBusiness();
  const pro = hasPro(business);
  const some = await hasInvoices(business.id);
  if (!pro && !some) return <PlanLock feature="Invoices for your bookings" />;
  if (!some)
    return (
      <section className="card p-6" data-testid="invoices-none">
        <h2 className="flex items-center gap-2 text-lg font-bold"><FileText size={20} className="text-brand" aria-hidden /> {business.invoicing ? "No invoices yet" : "Send invoices for your bookings"}</h2>
        <p className="mt-2 max-w-2xl text-[15px] text-muted">
          {business.invoicing
            ? "Open a booking and press “Invoice”. We fill it in, number it and work out the tax."
            : "One press on a booking makes an invoice with your details, the next number and the tax worked out. Print it, email it, or let clients get their own on their booking page."}
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          {business.invoicing ? <Link href="/app/bookings" className="btn-primary">See your bookings</Link> : null}
          <Link href="/app/settings/invoices" className={business.invoicing ? "btn-secondary" : "btn-primary"}>{business.invoicing ? "Tax & invoice settings" : "Set up invoices"}</Link>
        </div>
      </section>
    );
  await io();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const view = INVOICE_VIEWS.find((v) => v === sp.view) ?? "all";
  const period = PERIODS.find((p) => p.id === sp.period)?.id ?? "";
  const [{ rows, sums }, templates] = await Promise.all([invoicesFor(business, { q, view, period }), loadTemplates(business)]);
  const search = (over: { view?: InvoiceView } = {}) => {
    const params = new URLSearchParams();
    const wanted = over.view ?? view;
    if (wanted !== "all") params.set("view", wanted);
    if (q) params.set("q", q);
    if (period) params.set("period", period);
    return params.size ? `?${params}` : "";
  };

  return (
    <div className="space-y-6">
      {pro ? null : (
        <>
          <PlanLock feature="Making new invoices" />
          <p className="text-[15px] text-muted">The invoices you’ve made stay here, and their links keep working.</p>
        </>
      )}
      {sums.map((s) => (
        <dl key={s.currency} className="grid grid-cols-2 gap-3 lg:grid-cols-3" data-testid="invoice-sums">
          <Sum label={s.invoices === 1 ? "On 1 invoice" : `On ${s.invoices} invoices`} value={formatMoney(s.total, s.currency)} />
          {s.tax ? <Sum label="Tax in that" value={formatMoney(s.tax, s.currency)} /> : null}
          <Sum label="Still to be paid" value={formatMoney(s.open, s.currency)} />
        </dl>
      ))}

      <section className="card p-0">
        <div className="space-y-4 border-b border-line p-5">
          <form className="flex flex-wrap gap-2" role="search">
            {view === "all" ? null : <input type="hidden" name="view" value={view} />}
            <input className="field min-w-0 flex-1 basis-56" name="q" defaultValue={q} maxLength={80} aria-label="Find an invoice" placeholder="Number, name or email" />
            <select className="field w-auto" name="period" defaultValue={period} aria-label="When">
              {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            <button className="btn-secondary">Show</button>
          </form>
          <div className="flex flex-wrap items-center gap-2">
            {INVOICE_VIEWS.map((v) => (
              <Link key={v} href={`/app/invoices${search({ view: v })}`} aria-current={v === view ? "true" : undefined} className={`btn-sm btn ${v === view ? "bg-ink text-canvas" : "border border-line bg-surface text-ink"}`}>
                {VIEW_LABEL[v]}
              </Link>
            ))}
            <a href={`/app/invoices/export${search()}`} className="btn-ghost btn-sm ml-auto" download><Download size={15} aria-hidden /> For your bookkeeper (CSV)</a>
          </div>
        </div>
        {rows.length ? (
          <ul className="divide-y divide-line" data-testid="invoice-rows">
            {rows.map((r) => <InvoiceRow key={r.invoice.id} row={r} business={business} templates={templates} pro={pro} />)}
          </ul>
        ) : (
          <p className="p-5 text-[15px] text-muted">No invoices match that.</p>
        )}
        {rows.length === SHOWN ? <p className="border-t border-line p-5 text-sm text-muted">These are the newest {SHOWN}. Search, choose a period or download the file to see the rest.</p> : null}
      </section>
    </div>
  );
}

function Sum({ label, value }: { label: string; value: string }) {
  return (
    <div className="card flex flex-col-reverse justify-end p-4 pl-5">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}

function InvoiceRow({ row: { invoice: i, booking, client, paid, state }, business, templates, pro }: { row: Row; business: Business; templates: SavedTemplates; pro: boolean }) {
  const money = (minor: number) => formatMoney(minor, i.currency);
  const url = invoiceUrl(business, i);
  const { label, look } = STATE[state];
  const live = state !== "void";
  const tax = taxText(i.tax, i.currency);
  return (
    <li data-testid="invoice-row">
      <details className="group">
        <summary className="cursor-pointer list-none px-5 py-4 hover:bg-canvas/60 [&::-webkit-details-marker]:hidden">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className={`text-lg font-bold tabular-nums ${live ? "" : "text-muted line-through"}`}>{money(i.totalMinor)}</span>
            <span className={`badge ${look}`}>{label}</span>
            <span className="ml-auto text-sm text-muted">{formatDay(i.issuedOn)}</span>
          </span>
          <span className="mt-1 flex flex-wrap items-baseline gap-x-3 text-[15px] text-muted">
            <span className="min-w-0 flex-1 wrap-anywhere"><span className="font-semibold text-ink">{i.label}</span> · {i.buyer.name} · {i.lines[0].text}</span>
            <span className="text-sm font-semibold text-brand group-open:hidden">Open</span>
          </span>
        </summary>
        <div className="space-y-5 px-5 pb-5">
          <p className="max-w-2xl text-[15px] wrap-anywhere">
            {[
              `For the visit on ${formatDay(i.visitOn)}${booking ? `, booking #${booking.code}` : ""}.`,
              tax ? `Includes ${tax}.` : "",
              live && paid < i.totalMinor ? `${money(paid)} paid, ${money(i.totalMinor - paid)} to go.` : "",
              live && paid < i.totalMinor && i.dueOn ? `To be paid by ${formatDay(i.dueOn)}.` : "",
              i.emailedAt ? `Last emailed on ${formatDate(i.emailedAt, business.timezone)}.` : "",
              i.voidedAt ? `Cancelled on ${formatDate(i.voidedAt, business.timezone)}.` : "",
            ].filter(Boolean).join(" ")}
          </p>
          {state === "off" ? (
            <p className="max-w-2xl rounded-[12px] border border-accent/60 bg-accent/10 p-4 text-[15px]" data-testid="invoice-off">
              The booking was cancelled after you made this invoice. If nobody has to pay it, cancel the invoice too.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <a href={url} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">Open or print <ExternalLink size={14} aria-hidden /></a>
            <CopyButton text={url} />
            {live && client?.phone ? (
              <a
                href={messageLink("invoice", { name: client.name.split(" ")[0], business: business.name, service: i.lines[0].text, code: i.label, amount: money(i.totalMinor), link: url }, client.phone, templates, business.defaultLanguage)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary btn-sm"
              >
                <WhatsAppIcon size={15} /> WhatsApp
              </a>
            ) : null}
            {live ? (
              <form action={cancelInvoice.bind(null, i.id)}>
                <ConfirmButton className="btn-ghost btn-sm text-muted hover:text-alert" message={`Cancel ${i.label}? Its page then says that nothing has to be paid, and this can’t be undone. The booking stays.`}>Cancel this invoice</ConfirmButton>
              </form>
            ) : null}
          </div>
          {live && pro ? (
            <div className="space-y-4 border-t border-line pt-4">
              <SendInvoiceForm id={i.id} email={client?.email ?? ""} />
              {state === "off" || !booking || !business.invoicing ? null : (
                <details>
                  <summary className="cursor-pointer text-sm font-semibold text-brand">Something wrong on it?</summary>
                  <RedoInvoiceForm id={i.id} label={i.label} buyer={i.buyer} note={i.note ?? ""} />
                </details>
              )}
            </div>
          ) : null}
        </div>
      </details>
    </li>
  );
}

export default function InvoicesPage({ searchParams }: PageProps<"/app/invoices">) {
  return (
    <>
      <PageHeader title="Invoices" subtitle="Made from your bookings, numbered and with the tax worked out." />
      <Suspense fallback={<PageSkeleton />}>
        <Invoices searchParams={searchParams} />
      </Suspense>
    </>
  );
}
