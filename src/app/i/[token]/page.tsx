import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BookingThemeFooter } from "@/components/booking-footer";
import { Brand, BusinessAvatar } from "@/components/business-header";
import { CopyButton } from "@/components/copy-button";
import { PayMethods } from "@/components/pay-methods";
import { PrintButton } from "@/components/print-button";
import { hasPro } from "@/lib/access";
import { invoiceState, invoiceTitle, paidOf } from "@/lib/invoices";
import { formatMoney } from "@/lib/money";
import { displayValue, isMethodKind } from "@/lib/payment-methods";
import { taxLabel, taxNames } from "@/lib/tax";
import { dateKeyInZone, formatDate, formatDay } from "@/lib/time";
import { clientMetadata } from "@/server/client-metadata";
import { payWords } from "@/server/gift-cards";
import { invoiceByToken } from "@/server/invoices";
import { payOptions } from "@/server/payments";
import { listMethods } from "@/server/payments/manual";

export async function generateMetadata({ params }: PageProps<"/i/[token]">): Promise<Metadata> {
  const data = await invoiceByToken((await params).token);
  const robots = { index: false };
  if (!data) return { title: "Invoice", robots };
  // Also the name of the file, when it's saved as a PDF.
  return clientMetadata(data.business, { title: `${invoiceTitle(data.invoice)} ${data.invoice.label}`, description: `An invoice from ${data.business.name}.`, robots });
}

/**
 * An invoice, as a sheet to print: white in dark mode too. People pass its link on to a bookkeeper or an employer, so
 * nothing here leads to the booking's private page, where a visit can be moved or cancelled.
 */
async function InvoicePage({ params }: PageProps<"/i/[token]">) {
  const { token } = await params;
  await io();
  const data = await invoiceByToken(token);
  if (!data) notFound();
  const { invoice: i, business, booking } = data;
  const money = (minor: number) => formatMoney(minor, i.currency, true);
  const state = invoiceState(i, booking, dateKeyInZone(new Date(), business.timezone));
  const paid = state === "void" ? 0 : paidOf(i, booking);
  const byCard = Math.min(paid, booking?.giftMinor ?? 0);
  const left = i.totalMinor - paid;
  const pays = left > 0 && state !== "void" && state !== "off" && hasPro(business);
  const methods = pays ? await listMethods(business.id) : [];
  const online = pays && booking && !methods.length ? (await payOptions(business, booking)).length > 0 : false;
  const taxes = (i.tax?.lines ?? []).map((l) => <Sum key={l.name} label={taxLabel(l)} value={money(l.minor)} />);
  const net = taxes.length ? <Sum label={`Without ${taxNames(i.tax!)}`} value={money(i.totalMinor - i.taxMinor)} /> : null;

  return (
    <Brand business={business}>
      <article
        className="theme-light rounded-[16px] border border-t-[6px] border-line border-t-(--skin-accent) bg-white! p-6 text-[15px] shadow-soft sm:p-10 print:rounded-none print:border-x-0 print:border-b-0 print:px-0 print:pt-8 print:pb-0 print:shadow-none"
        data-testid="invoice"
      >
        {state === "void" ? (
          <p className="mb-7 rounded-[10px] border border-alert/50 bg-alert/5 p-3.5 font-semibold text-alert" data-testid="invoice-void">
            This invoice was cancelled on {formatDate(i.voidedAt!, business.timezone)}. Nothing has to be paid on it.
          </p>
        ) : null}
        <header className="flex flex-wrap items-start justify-between gap-x-10 gap-y-6">
          <div className="min-w-0 max-w-sm wrap-anywhere">
            {business.logoId ? <div className="mb-3"><BusinessAvatar name={business.name} logoId={business.logoId} size={60} /></div> : null}
            <p className="text-lg font-bold" dir="auto">{i.seller.name}</p>
            {i.seller.details ? <p className="whitespace-pre-line text-muted" dir="auto">{i.seller.details}</p> : null}
            {i.seller.taxNumber ? <p className="text-muted">Tax number: {i.seller.taxNumber}</p> : null}
          </div>
          <div className="sm:text-right">
            <h1 className="text-[28px] leading-tight font-bold tracking-[-0.01em]">{invoiceTitle(i)}</h1>
            <p className="font-semibold" data-testid="invoice-number">{i.label}</p>
          </div>
        </header>

        <div className="mt-8 flex flex-wrap justify-between gap-x-10 gap-y-6">
          <div className="min-w-0 max-w-sm wrap-anywhere" data-testid="invoice-buyer">
            <h2 className="text-sm font-semibold text-muted">Bill to</h2>
            <p className="mt-1 font-bold" dir="auto">{i.buyer.name}</p>
            {i.buyer.details ? <p className="whitespace-pre-line text-muted" dir="auto">{i.buyer.details}</p> : null}
          </div>
          <dl className="grid w-full grid-cols-[auto_auto] content-start justify-between gap-x-6 gap-y-1 sm:w-auto">
            <dt className="text-muted">Date</dt><dd className="text-right font-semibold">{formatDay(i.issuedOn)}</dd>
            <dt className="text-muted">Visit</dt><dd className="text-right font-semibold">{formatDay(i.visitOn)}</dd>
            {i.dueOn && left > 0 && state !== "void" ? <><dt className="text-muted">Please pay by</dt><dd className="text-right font-semibold" data-testid="invoice-due">{formatDay(i.dueOn)}</dd></> : null}
          </dl>
        </div>

        <table className="mt-8 w-full border-collapse text-left">
          <thead>
            <tr className="border-b-2 border-ink text-sm">
              <th scope="col" className="py-2 pr-4 font-semibold">What for</th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">Quantity</th>
              <th scope="col" className="py-2 pl-4 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {i.lines.map((l, n) => (
              <tr key={n} className="break-inside-avoid border-b border-line align-top" data-testid="invoice-line">
                <td className="py-3 pr-4 wrap-anywhere">
                  <span className="font-semibold" dir="auto">{l.text}</span>
                  {l.note ? <span className="block text-sm text-muted">{l.note}</span> : null}
                  {l.quantity > 1 ? <span className="block text-sm text-muted">{money(l.amountMinor / l.quantity)} each</span> : null}
                </td>
                <td className="px-2 py-3 text-right tabular-nums">{l.quantity}</td>
                <td className="py-3 pl-4 text-right whitespace-nowrap tabular-nums">{money(l.amountMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="mt-4 ml-auto w-full max-w-xs break-inside-avoid space-y-1.5" data-testid="invoice-sums">
          {i.tax?.included ? null : <>{net}{taxes}</>}
          <Sum label="Total" value={money(i.totalMinor)} strong />
          {i.tax?.included && net ? <div className="space-y-1.5 pb-1.5 text-sm">{net}{taxes}</div> : null}
          {byCard ? <Sum label="Paid by gift card" value={`−${money(byCard)}`} /> : null}
          {paid > byCard ? <Sum label="Paid" value={`−${money(paid - byCard)}`} /> : null}
          {state === "void" ? null : <Sum label="Left to pay" value={money(left)} strong />}
        </dl>

        {state === "off" ? (
          <p className="mt-6 rounded-[10px] border border-line bg-canvas p-3.5" data-testid="invoice-off">The booking this is for was cancelled. Please ask {business.name} before you pay anything.</p>
        ) : null}
        {i.note ? <p className="mt-8 whitespace-pre-line wrap-anywhere" dir="auto" data-testid="invoice-note">{i.note}</p> : null}
        {methods.length ? (
          // On paper the buttons below are no use.
          <div className="mt-8 hidden break-inside-avoid print:block">
            <h2 className="font-bold">How to pay</h2>
            {methods.map((m) => <p key={m.id} className="wrap-anywhere">{m.label}: {displayValue(isMethodKind(m.kind) ? m.kind : "link", m.value)}{m.accountName ? `, ${m.accountName}` : ""}</p>)}
            <p>Please add {i.label} to your payment.</p>
          </div>
        ) : null}
      </article>

      <div className="mt-6 print:hidden">
        <PrintButton label="Print or save as PDF" />
        {pays ? (
          <section className="card mt-6 max-w-lg p-5" data-testid="invoice-pay">
            <h2 className="font-bold">Pay {business.name} {formatMoney(left, i.currency)}</h2>
            {methods.length ? (
              <>
                <PayMethods methods={methods} amountMinor={left} currency={i.currency} reference={i.label} />
                <p className="mt-4 flex flex-wrap items-center gap-2 text-[15px]">
                  Add this to your payment, so they know what it’s for:
                  <span className="font-semibold whitespace-nowrap">{i.label}</span>
                  <CopyButton text={i.label} label="Copy" what="the invoice number" className="btn-ghost btn-sm" />
                </p>
              </>
            ) : (
              <p className="mt-1.5 whitespace-pre-line text-[15px] wrap-anywhere">{online ? "You can pay on the page of your booking. Its link is in the email you got when you booked." : payWords(business)}</p>
            )}
          </section>
        ) : null}
      </div>
    </Brand>
  );
}

function Sum({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-6 ${strong ? "border-t border-line pt-2 text-base font-bold" : ""}`}>
      <dt className={strong ? "" : "text-muted"}>{label}</dt>
      <dd className="whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  );
}

export default function Page(props: PageProps<"/i/[token]">) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 print:max-w-none print:p-0">
      <Suspense fallback={<div className="h-[40rem] animate-pulse rounded-[16px] bg-surface/60" />}>
        <InvoicePage {...props} />
      </Suspense>
      <div className="print:hidden"><BookingThemeFooter /></div>
    </main>
  );
}
