import type { Metadata } from "next";
import { msg } from "@/lib/i18n";
import { rich } from "@/lib/i18n/rich";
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
import { giftRef, giftState, payWords } from "@/lib/gift-cards";
import { dateKeyInZone } from "@/lib/time";
import { clientMetadata } from "@/server/client-metadata";
import { giftCardByToken } from "@/server/gift-cards";
import { mainLanguage, pageLanguage, pageWords } from "@/server/page-language";
import { listMethods } from "@/server/payments/manual";
import { PaidForm, UseCardLink } from "./parts";

export async function generateMetadata({ params }: PageProps<"/g/[token]">): Promise<Metadata> {
  const data = await giftCardByToken((await params).token);
  const robots = { index: false };
  if (!data) return { title: "Gift card", robots };
  const t = pageWords(mainLanguage(data.business));
  return clientMetadata(data.business, { title: t("Gift card"), description: t("A gift card for {name}.", { name: data.business.name }), robots });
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
  const t = await pageLanguage(business, { own: card.language });
  const money = (minor: number) => t.money(minor, card.currency);
  const state = giftState(card, dateKeyInZone(new Date(), business.timezone));

  if (state === "ordered") {
    const methods = card.saidPaidAt ? [] : await listMethods(business.id);
    const amount = money(card.amountMinor);
    return (
      <Brand business={business} t={t}>
        <BusinessHeader business={business} compact />
        <h1 className="mt-6 mb-5 text-2xl font-bold tracking-[-0.02em] skin-title">{card.saidPaidAt ? t("Thank you!") : t("Thanks, your order is in")}</h1>
        <GiftCardFace business={business.name} amount={amount} name={card.recipientName} faded />
        <p className="mt-4 text-[15px] text-muted wrap-anywhere">
          {rich(t, card.recipientEmail ? msg("Order {number} for {email}") : msg("Order {number}"), {
            number: <span className="font-semibold whitespace-nowrap text-ink" data-testid="gift-ref">{giftRef(card)}</span>,
            email: card.recipientEmail,
          })}
        </p>
        {card.saidPaidAt ? (
          <div role="status" className="card mt-6 flex gap-3 p-5" data-testid="gift-waiting">
            <Hourglass className="mt-0.5 shrink-0 text-accent" size={22} aria-hidden />
            <div>
              <p className="font-semibold">{t("{name} is checking your payment", { name: business.name })}</p>
              <p className="mt-1 text-[15px] text-muted">{rich(t, "We’ll email you at {email} as soon as the card works.", { email: <span className="wrap-anywhere">{card.buyerEmail}</span> })}</p>
            </div>
          </div>
        ) : (
          <section className="card mt-6 p-5" data-testid="gift-pay">
            <h2 className="font-bold">{t("Pay {name} {amount}", { name: business.name, amount })}</h2>
            {methods.length ? (
              <PayMethods methods={methods} amountMinor={card.amountMinor} currency={card.currency} reference={giftRef(card)} email={card.buyerEmail} />
            ) : (
              <p className="mt-1.5 whitespace-pre-line text-[15px] wrap-anywhere">{payWords(business, t)}</p>
            )}
            <p className="mt-4 flex flex-wrap items-center gap-2 text-[15px]">
              {t("Add this to your payment, so they know it’s from you:")}
              <span className="font-mono font-semibold whitespace-nowrap">{giftRef(card)}</span>
              <CopyButton text={giftRef(card)} label={t("Copy")} what={t("the reference")} className="btn-ghost btn-sm" />
            </p>
            <PaidForm token={token} business={business.name} />
          </section>
        )}
      </Brand>
    );
  }

  const works = state === "active";
  return (
    <Brand business={business} t={t}>
      <BusinessHeader business={business} compact />
      <h1 className="mt-6 mb-5 text-2xl font-bold tracking-[-0.02em] skin-title">
        {works ? (card.buyerName && card.recipientName ? t("A gift from {name}", { name: card.buyerName }) : t("Your gift card")) : t("This gift card")}
      </h1>
      {state === "void" ? null : (
        <GiftCardFace
          business={business.name}
          amount={money(card.balanceMinor)}
          note={card.balanceMinor !== card.amountMinor ? t("left of {amount}", { amount: money(card.amountMinor) }) : undefined}
          name={card.recipientName}
          code={works ? card.code : null}
          faded={!works}
        />
      )}
      {works ? (
        <>
          {card.message ? <p className="mt-5 whitespace-pre-line text-lg wrap-anywhere" data-testid="gift-message" dir="auto">“{card.message}”</p> : null}
          <p className="mt-5 text-[15px] text-muted" data-testid="gift-how">
            {t("Enter the code when you book online, or show it when you visit.")} {card.endsOn ? <>{rich(t, "Use it by {date}.", { date: <span className="font-semibold text-ink">{t.day(card.endsOn)}</span> })}</> : null}
          </p>
          {business.giftCards?.note ? <p className="mt-2 whitespace-pre-line text-[15px] text-muted wrap-anywhere" dir="auto">{business.giftCards.note}</p> : null}
          <div className="mt-6 flex flex-wrap gap-3 print:hidden">
            <UseCardLink slug={business.slug} code={card.code} />
            <CopyButton text={card.code} label={t("Copy the code")} className="btn-secondary" />
            <PrintButton />
          </div>
          <p className="mt-4 text-sm text-muted print:hidden">{t("Keep the code to yourself: whoever has it can use the card.")}</p>
        </>
      ) : (
        <div className="card mt-6 p-5" data-testid="gift-over">
          <p className="text-[15px]">
            {state === "used"
              ? t("There’s nothing left on this card. Enjoy your visits!")
              : state === "over"
                ? t("It could be used until {date}. Please ask {name} if you have questions.", { date: t.day(card.endsOn!), name: business.name })
                : card.activatedAt
                  ? t("It can’t be used any more. Please ask {name} if you have questions.", { name: business.name })
                  : t("This order was closed because it wasn’t paid.")}
          </p>
          <a href={`/${business.slug}`} className="btn-secondary btn-sm mt-4">{t("Visit {name}", { name: business.name })}</a>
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
