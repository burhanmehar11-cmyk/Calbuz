"use client";

import { useActionState } from "react";
import { CalendarDays, Printer } from "lucide-react";
import { FormError } from "@/components/form-error";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import { rememberGift } from "@/lib/gift-memory";
import { cardPaid } from "./actions";

/** "I've paid", with a note that helps the business find the payment. */
export function PaidForm({ token, business }: { token: string; business: string }) {
  const [state, action, pending] = useActionState(cardPaid.bind(null, token), undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="mt-4 space-y-3 border-t border-line pt-4">
      <p className="font-semibold">Paid? Let {business} know</p>
      <div>
        <label className="label" htmlFor="paid-ref">Transaction ID <span className="font-normal text-muted">(optional)</span></label>
        <input className="field" id="paid-ref" name="reference" maxLength={100} autoComplete="off" placeholder="From your payment receipt" />
      </div>
      <FormError message={state?.error} />
      <SubmitButton pendingText="Sending…" busy={pending}>I’ve paid</SubmitButton>
    </form>
  );
}

/** To the booking page, which fills the code in by itself. The code never goes into an address. */
export function UseCardLink({ slug, code }: { slug: string; code: string }) {
  return (
    <a href={`/${slug}`} className="btn-primary" onClick={() => rememberGift(slug, code)}>
      <CalendarDays size={18} aria-hidden /> Book a visit
    </a>
  );
}

export function PrintButton() {
  return (
    <button type="button" className="btn-secondary" onClick={() => window.print()}>
      <Printer size={18} aria-hidden /> Print
    </button>
  );
}
