"use client";

import { useT } from "@/components/lang";
import { useActionState, useEffect, useState } from "react";
import { openPage, thenOpenPage } from "@/components/booking-tags";
import { FormError } from "@/components/form-error";
import { GiftCardFace } from "@/components/gift-card-face";
import { SubmitButton } from "@/components/submit-button";
import { MAX_GIFT_MESSAGE, MAX_GIFT_NAME } from "@/lib/gift-cards";
import { orderCard } from "./actions";

const Optional = () => <span className="font-normal text-muted">{useT()("(optional)")}</span>;

export function GiftOrderForm({ slug, business, amounts, other }: {
  slug: string;
  business: string;
  amounts: { minor: number; label: string }[];
  /** The least and the most, when buyers may name their own amount. */
  other: { min: string; max: string } | null;
}) {
  const t = useT();
  const [state, action, pending] = useActionState(orderCard, undefined);
  const [amount, setAmount] = useState(amounts[0]?.minor ?? 0);
  const [typed, setTyped] = useState("");
  const [name, setName] = useState("");
  const to = state?.to;
  useEffect(() => {
    if (to) openPage(to);
  }, [to]);

  return (
    <form action={action} onSubmit={thenOpenPage(action)} className="mt-6 space-y-5" data-testid="gift-order">
      <input type="hidden" name="business" value={slug} />
      <input type="hidden" name="language" value={t.lang} />
      <GiftCardFace business={business} amount={amounts.find((a) => a.minor === amount)?.label ?? (typed.trim() || "…")} name={name.trim() || null} />
      <fieldset className="group/amount">
        <legend className="label">{t("Amount")}</legend>
        <div className="flex flex-wrap gap-2">
          {[...amounts, ...(other ? [{ minor: 0, label: t("Another amount") }] : [])].map((a) => (
            <label key={a.minor} className="flex min-h-11 cursor-pointer items-center rounded-[12px] border border-edge/60 bg-surface px-4 text-[15px] font-semibold tabular-nums has-[:checked]:border-brand has-[:checked]:bg-tint has-[:checked]:text-brand has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand">
              <input type="radio" name="amount" value={a.minor || "other"} checked={amount === a.minor} onChange={() => setAmount(a.minor)} className="sr-only" />
              {a.label}
            </label>
          ))}
        </div>
        {other ? (
          <div className="mt-3 hidden max-w-60 group-has-[[value=other]:checked]/amount:block">
            <label className="label" htmlFor="other">{t("How much?")}</label>
            <input className="field" id="other" name="other" inputMode="decimal" autoComplete="off" maxLength={20} value={typed} onChange={(e) => setTyped(e.target.value)} />
            <p className="hint">{t("From {min} to {max}.", { min: other.min, max: other.max })}</p>
          </div>
        ) : null}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="buyerName">{t("Your name")}</label>
          <input className="field" id="buyerName" name="buyerName" autoComplete="name" required maxLength={MAX_GIFT_NAME} />
        </div>
        <div>
          <label className="label" htmlFor="buyerEmail">{t("Your email")}</label>
          <input className="field" id="buyerEmail" name="buyerEmail" type="email" autoComplete="email" required maxLength={200} />
        </div>
      </div>
      <fieldset className="card space-y-4 p-4">
        <legend className="sr-only">{t("Who it’s for")}</legend>
        <div>
          <label className="label" htmlFor="recipientName">{t("Who is it for?")} <Optional /></label>
          <input className="field" id="recipientName" name="recipientName" autoComplete="off" maxLength={MAX_GIFT_NAME} placeholder={t("Their name")} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="recipientEmail">{t("Their email")} <Optional /></label>
          <input className="field" id="recipientEmail" name="recipientEmail" type="email" autoComplete="off" maxLength={200} />
          <p className="hint">{t("We email them the card once it’s paid. Leave this empty to give it to them yourself.")}</p>
        </div>
        <div>
          <label className="label" htmlFor="message">{t("A few words from you")} <Optional /></label>
          <textarea className="field min-h-20" id="message" name="message" maxLength={MAX_GIFT_MESSAGE} />
        </div>
      </fieldset>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <FormError message={state?.error} />
      <SubmitButton pendingText={t("One moment…")} busy={pending || !!to}>{t("Order the gift card")}</SubmitButton>
      <p className="text-center text-sm text-muted">{t("Next, you see how to pay {business}. The card works once they have your payment.", { business })}</p>
    </form>
  );
}
