import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { and, eq } from "drizzle-orm";
import { Check, ExternalLink, Gift, Search, X } from "lucide-react";
import { ConfirmButton } from "@/components/confirm-button";
import { CopyButton } from "@/components/copy-button";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { services, type Business, type GiftCard } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { giftRef, suggestAmounts, type GiftState } from "@/lib/gift-cards";
import { currencySymbol, formatMoney, minorToInput } from "@/lib/money";
import { formatDate, formatDay } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { giftCardsFor, hasGiftCards, type GiftCardLine } from "@/server/gift-cards";
import { clientUrl } from "@/server/messages";
import { listMethods } from "@/server/payments/manual";
import { paymentMissing, paymentReceived, removeOrder, stopCard, stopSelling } from "./actions";
import { BalanceForm, EmailCardForm, EndForm, GiftSettingsForm, MakeCardForm } from "./forms";

export const metadata: Metadata = { title: "Gift cards" };

const STATE: Record<Exclude<GiftState, "ordered">, { label: string; look: string }> = {
  active: { label: "Works", look: "bg-success/10 text-success" },
  used: { label: "Used up", look: "bg-line text-ink" },
  over: { label: "Ended", look: "bg-line text-ink" },
  void: { label: "Stopped", look: "bg-alert/10 text-alert" },
};

async function GiftCards({ searchParams }: { searchParams: PageProps<"/app/gift-cards">["searchParams"] }) {
  const { business } = await requireBusiness();
  const pro = hasPro(business);
  if (!pro && !(await hasGiftCards(business.id))) return <PlanLock feature="Gift cards on your booking page" />;
  await io();
  const { q } = await searchParams;
  const search = typeof q === "string" ? q.trim() : "";
  const [{ orders, cards, open, today }, prices, methods] = await Promise.all([
    giftCardsFor(business, search),
    db.select({ price: services.priceMinor }).from(services).where(and(eq(services.businessId, business.id), eq(services.active, true))),
    listMethods(business.id),
  ]);
  const saved = business.giftCards;
  const selling = pro && !!saved?.selling;
  const symbol = currencySymbol(business.currency);
  const amounts = saved?.amounts ?? suggestAmounts(prices.map((p) => p.price), business.currency);
  const settings = (
    <GiftSettingsForm
      amounts={amounts.map((a) => minorToInput(a, business.currency))}
      other={saved?.other ?? true}
      months={saved?.months ?? null}
      note={saved?.note ?? ""}
      symbol={symbol}
      selling={selling}
    />
  );
  const shop = clientUrl(business, `/${business.slug}/buy/gift-card`);

  return (
    <div className="space-y-6">
      {pro ? null : (
        <>
          <PlanLock feature="Selling new gift cards" />
          <p className="text-[15px] text-muted">The cards you’ve already sold keep working, on your booking page and here.</p>
        </>
      )}
      {pro && !selling ? (
        <section className="card p-6" data-testid="gift-off">
          <h2 className="flex items-center gap-2 text-lg font-bold"><Gift size={20} className="text-brand" aria-hidden /> Sell gift cards on your booking page</h2>
          <p className="mt-2 mb-6 max-w-2xl text-[15px] text-muted">
            People choose an amount and pay you the way your clients already do. Once you have the money, you press one button and we email the
            card. Its code pays for bookings on your page and at your desk until nothing is left on it.
          </p>
          {settings}
        </section>
      ) : null}
      {selling ? (
        <div className="card flex flex-wrap items-center gap-x-4 gap-y-3 p-4 pl-5" data-testid="gift-on">
          <p className="mr-auto flex items-center gap-2 font-semibold"><Gift size={18} className="text-brand" aria-hidden /> On sale on your booking page</p>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={shop} />
            <a href={shop} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">See the page <ExternalLink size={14} aria-hidden /></a>
          </div>
        </div>
      ) : null}
      {selling && !methods.length && !business.paymentInstructions ? (
        <p className="rounded-[12px] border border-accent/60 bg-accent/10 p-4 text-[15px]" data-testid="gift-no-methods">
          Buyers don’t see how to pay you yet. Add your payment links and accounts under <Link href="/app/integrations" className="font-semibold text-brand hover:underline">Integrations</Link>.
        </p>
      ) : null}

      {orders.length ? (
        <section className="card p-0" data-testid="gift-orders">
          <h2 className="border-b border-line px-5 py-4 font-bold">Waiting for payment</h2>
          <ul className="divide-y divide-line">{orders.map((o) => <Order key={o.id} order={o} business={business} />)}</ul>
        </section>
      ) : null}

      {saved || cards.length || search ? (
        <section className="card p-0">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-line px-5 py-4">
            <div>
              <h2 className="font-bold">Cards</h2>
              {open.map((o) => (
                <p key={o.currency} className="text-sm text-muted" data-testid="gift-open">
                  {formatMoney(o.left, o.currency)} still to be used on {o.cards === 1 ? "1 card" : `${o.cards} cards`}
                </p>
              ))}
            </div>
            {cards.length || search ? (
              <form className="flex min-w-0 gap-2" role="search">
                <input className="field min-w-0 py-1.5 text-[15px] sm:w-72" name="q" defaultValue={search} maxLength={80} aria-label="Find a card" placeholder="Code, number, name or email" />
                <button className="btn-secondary btn-sm min-h-10" aria-label="Search"><Search size={16} aria-hidden /></button>
              </form>
            ) : null}
          </div>
          {pro ? (
            <details className="border-b border-line" data-testid="gift-make-open">
              <summary className="cursor-pointer px-5 py-3.5 text-[15px] font-semibold text-brand">Make a card yourself</summary>
              <div className="px-5 pt-1 pb-5">
                <p className="mb-4 max-w-2xl text-sm text-muted">For a card you sold in person, a thank-you or a prize. It works right away.</p>
                <MakeCardForm symbol={symbol} today={today} />
              </div>
            </details>
          ) : null}
          {cards.length ? (
            <ul className="divide-y divide-line" data-testid="gift-rows">
              {cards.map((c) => <Card key={c.card.id} {...c} business={business} today={today} />)}
            </ul>
          ) : (
            <p className="p-5 text-[15px] text-muted">{search ? `Nothing found for “${search}”.` : "No cards yet. When someone buys one and you confirm the payment, it shows here."}</p>
          )}
        </section>
      ) : null}

      {selling ? (
        <section className="card p-5">
          <h2 className="mb-5 font-bold">What you sell</h2>
          {settings}
          <form action={stopSelling} className="mt-6 border-t border-line pt-4">
            <ConfirmButton className="btn-ghost btn-sm -ml-3 text-alert" message="Stop selling gift cards? They leave your booking page. Cards already sold keep working.">Stop selling gift cards</ConfirmButton>
          </form>
        </section>
      ) : null}
    </div>
  );
}

function Order({ order: o, business }: { order: GiftCard; business: Business }) {
  return (
    <li className="p-5" data-testid="gift-order-row">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <p className="text-lg font-bold tabular-nums">{formatMoney(o.amountMinor, o.currency)}</p>
        <span className="font-semibold text-muted">{giftRef(o)}</span>
        <span className={`badge ${o.saidPaidAt ? "bg-accent/20 text-ink" : "bg-line text-ink"}`}>{o.saidPaidAt ? "Says it’s paid" : "Not paid yet"}</span>
        <span className="ml-auto text-sm text-muted">{formatDate(o.createdAt, business.timezone)}</span>
      </div>
      <p className="mt-1.5 text-[15px] wrap-anywhere">
        {o.buyerName} · <a href={`mailto:${o.buyerEmail}`} className="text-brand hover:underline">{o.buyerEmail}</a>
        {o.recipientName || o.recipientEmail ? <span className="text-muted"> · for {[o.recipientName, o.recipientEmail].filter(Boolean).join(", ")}</span> : null}
      </p>
      {o.paidReference ? <p className="mt-1 text-[15px] wrap-anywhere">Their note: <span className="font-semibold">{o.paidReference}</span></p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <form action={paymentReceived.bind(null, o.id)}>
          <SubmitButton className="btn-primary btn-sm" pendingText="One moment…"><Check size={15} aria-hidden /> Payment received</SubmitButton>
        </form>
        {o.saidPaidAt ? (
          <form action={paymentMissing.bind(null, o.id)}>
            <ConfirmButton className="btn-secondary btn-sm" message={`Tell ${o.buyerName} that you couldn’t find the payment? They get an email and can try again.`}><X size={15} aria-hidden /> Not received</ConfirmButton>
          </form>
        ) : null}
        <form action={removeOrder.bind(null, o.id)}>
          <ConfirmButton className="btn-ghost btn-sm text-muted hover:text-alert" message="Remove this order? The card won’t work, and the buyer’s details are deleted.">Remove</ConfirmButton>
        </form>
      </div>
      <p className="mt-2 text-sm text-muted">Check your account first. The card works as soon as you press “Payment received”, and we email it.</p>
    </li>
  );
}

function lineText({ kind, note, booking }: GiftCardLine) {
  const visit = booking ? `${booking.service}, ${booking.client}, #${booking.code}` : "a booking";
  switch (kind) {
    case "start": return "Put on the card";
    case "used": return visit;
    case "returned": return `Back from ${visit}`;
    default: return note ? `Changed by you: ${note}` : "Changed by you";
  }
}

function Card({ card: c, state, history, business, today }: { card: GiftCard; state: GiftState; history: GiftCardLine[]; business: Business; today: string }) {
  const money = (minor: number) => formatMoney(minor, c.currency);
  const url = clientUrl(business, `/g/${c.token}`);
  const { label, look } = STATE[state === "ordered" ? "active" : state];
  const works = c.status === "active";
  return (
    <li data-testid="gift-row">
      <details className="group">
        <summary className="cursor-pointer list-none px-5 py-4 hover:bg-canvas/60 [&::-webkit-details-marker]:hidden">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-lg font-bold tabular-nums">{money(c.balanceMinor)}</span>
            {c.balanceMinor !== c.amountMinor ? <span className="text-sm text-muted">of {money(c.amountMinor)}</span> : null}
            <span className={`badge ${look}`}>{label}</span>
            <span className="ml-auto text-sm font-semibold text-brand group-open:hidden">Open</span>
          </span>
          <span className="mt-1 block text-[15px] text-muted wrap-anywhere">
            <span className="font-mono font-semibold text-ink">{c.code}</span> · {giftRef(c)}
            {c.recipientName ? ` · for ${c.recipientName}` : ""}{c.buyerName ? ` · from ${c.buyerName}` : ""}
          </span>
        </summary>
        <div className="space-y-5 px-5 pb-5">
          <ul className="max-w-2xl divide-y divide-line rounded-[12px] border border-line px-4 text-[15px]" data-testid="gift-history">
            {history.map((h) => (
              <li key={h.id} className="flex items-baseline gap-3 py-2">
                <span className="w-24 shrink-0 text-sm text-muted">{formatDate(h.at, business.timezone)}</span>
                <span className="min-w-0 flex-1 wrap-anywhere">{lineText(h)}</span>
                <span className="shrink-0 font-semibold tabular-nums">{h.amountMinor < 0 ? "−" : "+"}{money(Math.abs(h.amountMinor))}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted wrap-anywhere">
            {[
              c.buyerEmail ? `Bought by ${c.buyerName}, ${c.buyerEmail}.` : "Made by you.",
              c.recipientEmail ? `Emailed to ${c.recipientEmail}.` : "",
              c.endsOn ? `Works until ${formatDay(c.endsOn)}.` : "No end date.",
            ].filter(Boolean).join(" ")}
          </p>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={url} label="Copy its link" />
            <a href={url} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">Open or print <ExternalLink size={14} aria-hidden /></a>
            {works ? (
              <form action={stopCard.bind(null, c.id)}>
                <ConfirmButton className="btn-ghost btn-sm text-muted hover:text-alert" message={`Stop this card? ${money(c.balanceMinor)} on it can’t be used any more, and this can’t be undone.`}>Stop this card</ConfirmButton>
              </form>
            ) : null}
          </div>
          {works ? (
            <div className="grid gap-5 border-t border-line pt-4 lg:grid-cols-3">
              <EmailCardForm id={c.id} email={c.recipientEmail ?? c.buyerEmail ?? ""} />
              <BalanceForm id={c.id} symbol={currencySymbol(c.currency)} />
              <EndForm id={c.id} endsOn={c.endsOn} today={today} />
            </div>
          ) : null}
        </div>
      </details>
    </li>
  );
}

export default function GiftCardsPage({ searchParams }: PageProps<"/app/gift-cards">) {
  return (
    <>
      <PageHeader title="Gift cards" subtitle="A present for your clients’ friends, and money for you before the visit." />
      <Suspense fallback={<PageSkeleton />}>
        <GiftCards searchParams={searchParams} />
      </Suspense>
    </>
  );
}
