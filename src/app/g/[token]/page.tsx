import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Hourglass } from "lucide-react";
import { BookingThemeFooter } from "@/components/booking-footer";
import { Brand, BusinessHeader } from "@/components/business-header";
import { CopyButton } from "@/components/copy-button";
import { GiftCardFace } from "@/components/gift-card-face";
import { PayMethods } from "@/components/pay-methods";
import { PrintButton } from "@/components/print-button";
import { giftRef, giftState } from "@/lib/gift-cards";
import { formatMoney } from "@/lib/money";
import { dateKeyInZone, formatDay } from "@/lib/time";
import { clientMetadata } from "@/server/client-metadata";
import { giftCardByToken, payWords } from "@/server/gift-cards";
import { listMethods } from "@/server/payments/manual";
import { PaidForm, UseCardLink } from "./parts";

export async function generateMetadata({ params }: PageProps<"/g/[token]">): Promise<Metadata> {
  const data = await giftCardByToken((await params).token);
  const robots = { index: false };
  return data ? clientMetadata(data.business, { title: "Gift card", description: `A gift card for ${data.business.name}.`, robots }) : { title: "Gift card", robots };
}

/**
 * A gift card, or the order for one. Its buyer and whoever it's for have the same link, so it never says what the card
 * was used for. A private page: no tags run here, and links out are plain <a>.
 */
async function GiftCardPage({ params }: PageProps<"/g/[token]">) {
  const { token } = await params;
  await io();
  const data = await giftCardByToken(token);
  if (!data) notFound();
  const { card, business } = data;
  const money = (minor: number) => formatMoney(minor, card.currency);
  const state = giftState(card, dateKeyInZone(new Date(), business.timezone));

  if (state === "ordered") {
    const methods = card.saidPaidAt ? [] : await listMethods(business.id);
    const amount = money(card.amountMinor);
    return (
      <Brand business={business}>
        <BusinessHeader business={business} compact />
        <h1 className="mt-6 mb-5 text-2xl font-bold tracking-[-0.02em] skin-title">{card.saidPaidAt ? "Thank you!" : "Thanks, your order is in"}</h1>
        <GiftCardFace business={business.name} amount={amount} name={card.recipientName} faded />
        <p className="mt-4 text-[15px] text-muted wrap-anywhere">
          Order <span className="font-semibold whitespace-nowrap text-ink" data-testid="gift-ref">{giftRef(card)}</span>
          {card.recipientEmail ? ` for ${card.recipientEmail}` : ""}
        </p>
        {card.saidPaidAt ? (
          <div role="status" className="card mt-6 flex gap-3 p-5" data-testid="gift-waiting">
            <Hourglass className="mt-0.5 shrink-0 text-accent" size={22} aria-hidden />
            <div>
              <p className="font-semibold">{business.name} is checking your payment</p>
              <p className="mt-1 text-[15px] text-muted">We’ll email you at <span className="wrap-anywhere">{card.buyerEmail}</span> as soon as the card works.</p>
            </div>
          </div>
        ) : (
          <section className="card mt-6 p-5" data-testid="gift-pay">
            <h2 className="font-bold">Pay {business.name} {amount}</h2>
            {methods.length ? (
              <PayMethods methods={methods} amountMinor={card.amountMinor} currency={card.currency} reference={giftRef(card)} email={card.buyerEmail} />
            ) : (
              <p className="mt-1.5 whitespace-pre-line text-[15px] wrap-anywhere">{payWords(business)}</p>
            )}
            <p className="mt-4 flex flex-wrap items-center gap-2 text-[15px]">
              Add this to your payment, so they know it’s from you:
              <span className="font-mono font-semibold whitespace-nowrap">{giftRef(card)}</span>
              <CopyButton text={giftRef(card)} label="Copy" what="the reference" className="btn-ghost btn-sm" />
            </p>
            <PaidForm token={token} business={business.name} />
          </section>
        )}
      </Brand>
    );
  }

  const works = state === "active";
  return (
    <Brand business={business}>
      <BusinessHeader business={business} compact />
      <h1 className="mt-6 mb-5 text-2xl font-bold tracking-[-0.02em] skin-title">
        {works ? (card.buyerName && card.recipientName ? `A gift from ${card.buyerName}` : "Your gift card") : "This gift card"}
      </h1>
      {state === "void" ? null : (
        <GiftCardFace
          business={business.name}
          amount={money(card.balanceMinor)}
          note={card.balanceMinor !== card.amountMinor ? `left of ${money(card.amountMinor)}` : undefined}
          name={card.recipientName}
          code={works ? card.code : null}
          faded={!works}
        />
      )}
      {works ? (
        <>
          {card.message ? <p className="mt-5 whitespace-pre-line text-lg wrap-anywhere" data-testid="gift-message">“{card.message}”</p> : null}
          <p className="mt-5 text-[15px] text-muted" data-testid="gift-how">
            Enter the code when you book online, or show it when you visit. {card.endsOn ? <>Use it by <span className="font-semibold text-ink">{formatDay(card.endsOn)}</span>.</> : null}
          </p>
          {business.giftCards?.note ? <p className="mt-2 whitespace-pre-line text-[15px] text-muted wrap-anywhere">{business.giftCards.note}</p> : null}
          <div className="mt-6 flex flex-wrap gap-3 print:hidden">
            <UseCardLink slug={business.slug} code={card.code} />
            <CopyButton text={card.code} label="Copy the code" className="btn-secondary" />
            <PrintButton />
          </div>
          <p className="mt-4 text-sm text-muted print:hidden">Keep the code to yourself: whoever has it can use the card.</p>
        </>
      ) : (
        <div className="card mt-6 p-5" data-testid="gift-over">
          <p className="text-[15px]">
            {state === "used"
              ? "There’s nothing left on this card. Enjoy your visits!"
              : state === "over"
                ? `It could be used until ${formatDay(card.endsOn!)}. Please ask ${business.name} if you have questions.`
                : card.activatedAt
                  ? `It can’t be used any more. Please ask ${business.name} if you have questions.`
                  : "This order was closed because it wasn’t paid."}
          </p>
          <a href={`/${business.slug}`} className="btn-secondary btn-sm mt-4">Visit {business.name}</a>
        </div>
      )}
    </Brand>
  );
}

export default function Page(props: PageProps<"/g/[token]">) {
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[12px] bg-surface/60" />}>
        <GiftCardPage {...props} />
      </Suspense>
      <div className="print:hidden"><BookingThemeFooter /></div>
    </main>
  );
}
