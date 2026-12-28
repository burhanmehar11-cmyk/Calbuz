"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import { GIFT_MONTHS, MAX_GIFT_AMOUNTS, MAX_GIFT_MESSAGE, MAX_GIFT_NAME, MAX_GIFT_NOTE, monthsLabel } from "@/lib/gift-cards";
import { changeBalance, changeEnd, emailCard, makeCard, saveGiftSettings, type GiftFormState } from "./actions";

const Optional = () => <span className="font-normal text-muted">(optional)</span>;

/** Empties a form once it has worked, and keeps what was typed when it hasn't. */
function useEmptied(state: GiftFormState) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) form.current?.reset();
  }, [state]);
  return form;
}

export function GiftSettingsForm({ amounts, other, months, note, symbol, selling }: {
  /** As typed: "50". */
  amounts: string[];
  other: boolean;
  months: number | null;
  note: string;
  symbol: string;
  selling: boolean;
}) {
  const [state, action, pending] = useActionState(saveGiftSettings, undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="space-y-5" data-testid="gift-settings">
      <fieldset>
        <legend className="label">Amounts people can choose</legend>
        <div className="grid max-w-xl grid-cols-2 gap-2 sm:grid-cols-3">
          {Array.from({ length: MAX_GIFT_AMOUNTS }, (_, i) => (
            <div key={i} className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 max-w-10 -translate-y-1/2 truncate text-sm text-muted" aria-hidden>{symbol}</span>
              <input className={`field ${symbol.length > 1 ? "pl-13" : "pl-8"}`} name="amount" aria-label={`Amount ${i + 1}`} inputMode="decimal" autoComplete="off" maxLength={14} defaultValue={amounts[i] ?? ""} />
            </div>
          ))}
        </div>
        <p className="hint mt-1.5">Fill in as many as you like.</p>
      </fieldset>
      <label className="flex items-start gap-2.5 text-[15px]">
        <input type="checkbox" name="other" defaultChecked={other} className="mt-1 size-4 accent-brand" />
        <span>
          People may also type another amount
          <span className="block text-sm text-muted">From your smallest amount up to ten times your largest.</span>
        </span>
      </label>
      <div className="max-w-xs">
        <label className="label" htmlFor="gift-months">How long can a card be used?</label>
        <select id="gift-months" name="months" className="field" defaultValue={months ?? ""}>
          <option value="">No end date</option>
          {GIFT_MONTHS.map((m) => <option key={m} value={m}>{monthsLabel(m)}</option>)}
        </select>
        <p className="hint">It counts from the day you have the money. Check your local rules on end dates first.</p>
      </div>
      <div className="max-w-xl">
        <label className="label" htmlFor="gift-note">Anything people should know? <Optional /></label>
        <textarea id="gift-note" name="note" className="field min-h-20" maxLength={MAX_GIFT_NOTE} defaultValue={note} placeholder="For example: for all our services, not for products." />
        <p className="hint">Shown where people buy a card, on the card’s page and in its email.</p>
      </div>
      <FormStatus state={state} />
      <SubmitButton className="btn-primary" busy={pending}>{selling ? "Save" : "Start selling gift cards"}</SubmitButton>
    </form>
  );
}

export function MakeCardForm({ symbol, today }: { symbol: string; today: string }) {
  const [state, action, pending] = useActionState(makeCard, undefined);
  const form = useEmptied(state);
  return (
    <form ref={form} action={action} onSubmit={keepFields(action)} className="space-y-4" data-testid="gift-make">
      <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <label className="label block">
          Amount in {symbol}
          <input className="field mt-1.5" name="amount" inputMode="decimal" autoComplete="off" maxLength={20} required />
        </label>
        <label className="label block">
          <span>Last day to use it <Optional /></span>
          <input className="field mt-1.5" name="endsOn" type="date" min={today} max="9999-12-31" />
        </label>
        <label className="label block">
          <span>For <Optional /></span>
          <input className="field mt-1.5" name="name" maxLength={MAX_GIFT_NAME} autoComplete="off" placeholder="Their name" />
        </label>
        <label className="label block">
          <span>Their email <Optional /></span>
          <input className="field mt-1.5" name="email" type="email" maxLength={200} autoComplete="off" />
          <span className="hint block font-normal">We email them the card. Leave it empty to hand it over yourself.</span>
        </label>
        <label className="label block sm:col-span-2">
          <span>A few words on the card <Optional /></span>
          <textarea className="field mt-1.5 min-h-16" name="message" maxLength={MAX_GIFT_MESSAGE} />
        </label>
      </div>
      <FormStatus state={state} />
      <SubmitButton className="btn-primary btn-sm" busy={pending} pendingText="Making…">Make the card</SubmitButton>
    </form>
  );
}

export function EmailCardForm({ id, email }: { id: string; email: string }) {
  const [state, action, pending] = useActionState(emailCard.bind(null, id), undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="space-y-2">
      <label className="label mb-1.5 block" htmlFor={`gift-email-${id}`}>Email this card</label>
      <div className="flex gap-2">
        <input id={`gift-email-${id}`} className="field min-w-0 py-1.5 text-[15px]" name="email" type="email" maxLength={200} required defaultValue={email} />
        <SubmitButton className="btn-secondary btn-sm min-h-10" busy={pending} pendingText="Sending…">Send</SubmitButton>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

export function BalanceForm({ id, symbol }: { id: string; symbol: string }) {
  const [state, action, pending] = useActionState(changeBalance.bind(null, id), undefined);
  const form = useEmptied(state);
  return (
    <form ref={form} action={action} onSubmit={keepFields(action)} className="space-y-2">
      <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px]">
        <legend className="label">Change the amount on it</legend>
        <label className="flex items-center gap-1.5"><input type="radio" name="way" value="off" defaultChecked className="size-4 accent-brand" /> Take off</label>
        <label className="flex items-center gap-1.5"><input type="radio" name="way" value="on" className="size-4 accent-brand" /> Add</label>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <input className="field w-28 py-1.5 text-[15px]" name="amount" inputMode="decimal" autoComplete="off" maxLength={20} required aria-label={`Amount in ${symbol}`} placeholder={symbol} />
        <input className="field min-w-0 flex-1 basis-36 py-1.5 text-[15px]" name="note" maxLength={MAX_GIFT_NAME} aria-label="Why? Only you see this" placeholder="Note to yourself" />
        <SubmitButton className="btn-secondary btn-sm min-h-10" busy={pending}>Save</SubmitButton>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

export function EndForm({ id, endsOn, today }: { id: string; endsOn: string | null; today: string }) {
  const [state, action, pending] = useActionState(changeEnd.bind(null, id), undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="space-y-2">
      <label className="label mb-1.5 block" htmlFor={`gift-end-${id}`}>Last day to use it</label>
      <div className="flex gap-2">
        <input id={`gift-end-${id}`} className="field min-w-0 py-1.5 text-[15px]" name="endsOn" type="date" min={today} max="9999-12-31" defaultValue={endsOn ?? ""} />
        <SubmitButton className="btn-secondary btn-sm min-h-10" busy={pending}>Save</SubmitButton>
      </div>
      <p className="hint">Empty it for no end date.</p>
      <FormStatus state={state} />
    </form>
  );
}
