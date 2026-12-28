"use client";

import { useActionState, useState } from "react";
import { createWalkIn } from "../../actions";
import { ExtrasPicker } from "@/components/extras-picker";
import { FormError } from "@/components/form-error";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import type { ServiceExtra, TaxSettings } from "@/db/schema";
import { extrasMinutes, extrasParam, extrasPrice, pickExtras, type Chosen } from "@/lib/extras";
import { formatMoney } from "@/lib/money";
import { taxNames, taxOnTop, withTax } from "@/lib/tax";
import { lengthLabel } from "@/lib/time";

export function WalkInForm({
  services,
  currency,
  staff,
  defaultDate,
  defaultTime,
  phonePlaceholder,
  whatsappUpdates = false,
  waiting = null,
}: {
  services: { id: string; name: string; durationMinutes: number; priceMinor: number; tax: TaxSettings | null; extras: ServiceExtra[] }[];
  currency: string;
  staff: { id: string; name: string }[];
  defaultDate: string;
  defaultTime: string;
  phonePlaceholder: string;
  /** Clinic queue on: offer WhatsApp ticket, turn and follow-up messages. */
  whatsappUpdates?: boolean;
  /** Someone from the waiting list, to fill the form in with. */
  waiting?: { id: string; name: string; phone: string; email: string; serviceId: string; staffId: string; extras: Chosen; wish: string } | null;
}) {
  const [state, action, pending] = useActionState(createWalkIn, undefined);
  const [serviceId, setServiceId] = useState(waiting?.serviceId ?? services[0]?.id);
  const [chosen, setChosen] = useState<Chosen>(waiting?.extras ?? {});
  const service = services.find((s) => s.id === serviceId) ?? services[0];
  const extras = pickExtras(service.extras, extrasParam(chosen)) ?? [];
  const { total, tax } = withTax(service.priceMinor + extrasPrice(extras), service.tax);
  return (
    <form action={action} onSubmit={keepFields(action)} className="card space-y-4 p-5">
      <FormError message={state?.error} />
      {waiting ? (
        <>
          <input type="hidden" name="waiting" value={waiting.id} />
          <p className="rounded-xl bg-tint p-4 text-sm" data-testid="from-waitlist"><strong>{waiting.name}</strong> is on your waiting list for {waiting.wish}. Booking them here takes them off it.</p>
        </>
      ) : null}
      <fieldset>
        <legend className="label">How did they book?</legend>
        <div className="flex gap-2">
          {[
            ["walk_in", "Walk-in"],
            ["phone", "Phone call"],
          ].map(([value, label], i) => (
            <label key={value} className="flex-1">
              <input type="radio" name="source" value={value} defaultChecked={waiting ? value === "phone" : i === 0} className="peer sr-only" />
              <span className="btn-secondary w-full peer-checked:border-brand peer-checked:bg-tint peer-checked:text-brand">
                {label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="name">Client name</label>
          <input className="field" id="name" name="name" required autoComplete="off" defaultValue={waiting?.name} />
        </div>
        <div>
          <label className="label" htmlFor="phone">Mobile number</label>
          <input className="field" id="phone" name="phone" type="tel" inputMode="tel" placeholder={phonePlaceholder} defaultValue={waiting?.phone} />
        </div>
        <div>
          <label className="label" htmlFor="email">Email <span className="font-normal text-muted">(phone or email needed)</span></label>
          <input className="field" id="email" name="email" type="email" defaultValue={waiting?.email} />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="serviceId">Service</label>
        <select className="field" id="serviceId" name="serviceId" required value={service.id} onChange={(e) => { setServiceId(e.target.value); setChosen({}); }}>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.durationMinutes} min)
            </option>
          ))}
        </select>
      </div>
      {service.extras.length ? (
        <div data-testid="desk-extras">
          <p className="label">Extras <span className="font-normal text-muted">(optional)</span></p>
          <ExtrasPicker key={service.id} extras={service.extras} chosen={chosen} currency={currency} onChange={setChosen} />
          <input type="hidden" name="extras" value={extrasParam(chosen)} />
          {extras.length ? <p className="mt-2 text-sm font-semibold" role="status">{[total ? `Total ${formatMoney(total, currency)}${taxOnTop(tax) ? ` with ${taxNames(tax!)}` : ""}` : null, lengthLabel(service.durationMinutes + extrasMinutes(extras))].filter(Boolean).join(" · ")}</p> : null}
        </div>
      ) : null}
      {staff.length > 0 ? (
        <div>
          <label className="label" htmlFor="staffId">With</label>
          <select className="field" id="staffId" name="staffId" defaultValue={waiting?.staffId ?? ""}>
            <option value="">Anyone available</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label" htmlFor="date">Date</label>
          <input className="field" id="date" name="date" type="date" required defaultValue={defaultDate} />
        </div>
        <div>
          <label className="label" htmlFor="time">Time</label>
          <input className="field" id="time" name="time" type="time" required step={300} defaultValue={defaultTime} />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="notes">Note <span className="font-normal text-muted">(optional)</span></label>
        <input className="field" id="notes" name="notes" maxLength={500} />
      </div>
      {whatsappUpdates ? (
        <label className="flex items-start gap-3">
          <input type="checkbox" name="whatsappOptIn" className="mt-1 size-5 accent-brand" />
          <span>
            <span className="block font-semibold">Patient agreed to WhatsApp updates</span>
            <span className="text-sm text-muted">Ticket number, a heads-up about 15 minutes before their turn, and a follow-up. Only tick this if they said yes.</span>
          </span>
        </label>
      ) : null}
      <SubmitButton busy={pending} pendingText="Booking…">Book it</SubmitButton>
      <p className="text-center text-sm text-muted">With an email, the confirmation and calendar file are emailed. Next, you can also send it on WhatsApp.</p>
    </form>
  );
}
