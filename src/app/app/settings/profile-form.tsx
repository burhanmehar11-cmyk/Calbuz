"use client";

import { hasPro, hasTeam } from "@/lib/access";
import { useActionState } from "react";
import { saveProfile } from "../actions";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { TimeZoneSelect } from "@/components/time-zone-select";
import { PlanLock } from "@/components/plan-lock";
import type { Business, ContactMode, Language } from "@/db/schema";
import { LANGUAGE_LABELS } from "@/lib/whatsapp";

export interface ProfileValues {
  name: string;
  description: string;
  whatsapp: string;
  address: string;
  mapsUrl: string;
  paymentInstructions: string;
  defaultLanguage: Language;
  country: string;
  timezone: string;
  currency: string;
  contactMode: ContactMode;
  minNoticeHours: number;
  bookingWindowDays: number;
  slotIncrementMinutes: number;
  allowPayAtVisit: boolean;
  fridayBreakEnabled: boolean;
  clinicQueueEnabled: boolean;
  fridayBreakStart: string;
  fridayBreakEnd: string;
}

export function ProfileForm({
  plan,
  initial,
  countries,
  zones,
  currencies,
}: {
  initial: ProfileValues;
  plan: Business["plan"];
  countries: { code: string; name: string }[];
  zones: string[];
  currencies: string[];
}) {
  const [state, action] = useActionState(saveProfile, undefined);
  return (
    <form action={action} className="space-y-5">
      <section className="card space-y-4 p-5">
        <h2 className="font-bold">Business profile</h2>
        <div>
          <label className="label" htmlFor="name">Business name</label>
          <input className="field" id="name" name="name" required defaultValue={initial.name} />
        </div>
        <div>
          <label className="label" htmlFor="description">Short description</label>
          <textarea className="field min-h-20" id="description" name="description" maxLength={500} defaultValue={initial.description} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="whatsapp">WhatsApp number</label>
            <input className="field" id="whatsapp" name="whatsapp" type="tel" defaultValue={initial.whatsapp} />
          </div>
          <div>
            <label className="label" htmlFor="defaultLanguage">Message language</label>
            <select className="field" id="defaultLanguage" name="defaultLanguage" defaultValue={initial.defaultLanguage}>
              {Object.entries(LANGUAGE_LABELS).map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="contactMode">Clients get confirmations by</label>
          <select className="field" id="contactMode" name="contactMode" defaultValue={initial.contactMode}>
            <option value="whatsapp">WhatsApp (phone number asked first)</option>
            <option value="email">Email</option>
            <option value="both">WhatsApp and email (both asked)</option>
          </select>
          <p className="hint">Email confirmations and reminders are sent automatically. WhatsApp messages open on your phone with one tap.</p>
        </div>
        <div>
          <label className="label" htmlFor="address">Address</label>
          <input className="field" id="address" name="address" defaultValue={initial.address} />
        </div>
        <div>
          <label className="label" htmlFor="mapsUrl">Google Maps link <span className="font-normal text-muted">(optional)</span></label>
          <input className="field" id="mapsUrl" name="mapsUrl" type="url" defaultValue={initial.mapsUrl} placeholder="https://maps.app.goo.gl/…" />
        </div>
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="font-bold">Region</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="country">Country</label>
            <select className="field" id="country" name="country" defaultValue={initial.country}>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>{c.name}</option>
              ))}
            </select>
            <p className="hint">Used to read local phone numbers.</p>
          </div>
          <div>
            <label className="label" htmlFor="timezone">Time zone</label>
            <TimeZoneSelect zones={zones} id="timezone" name="timezone" defaultValue={initial.timezone} />
          </div>
          <div>
            <label className="label" htmlFor="currency">Currency</label>
            <select className="field" id="currency" name="currency" defaultValue={initial.currency}>
              {currencies.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {hasPro({ plan }) ? (
        <section className="card space-y-4 p-5">
          <h2 className="font-bold">Payments</h2>
          <div>
            <label className="label" htmlFor="paymentInstructions">How clients pay a deposit</label>
            <input
              className="field"
              id="paymentInstructions"
              name="paymentInstructions"
              maxLength={200}
              defaultValue={initial.paymentInstructions}
              placeholder="e.g. Bank transfer to IBAN …, or paypal.me/yourname"
            />
            <p className="hint">Shown to clients who owe a deposit when you haven’t added ways to pay in Integrations → Payments. Payment links and wallets you add there come with Pay and “I’ve paid” buttons.</p>
          </div>
          <label className="flex items-start gap-3">
            <input type="checkbox" name="allowPayAtVisit" defaultChecked={initial.allowPayAtVisit} className="mt-1 size-5 accent-brand" />
            <span>
              <span className="block font-semibold">Allow pay at visit</span>
              <span className="text-sm text-muted">For services without a deposit, clients pay when they come.</span>
            </span>
          </label>
        </section>
      ) : <PlanLock feature="Payments" />}

      {hasTeam({ plan }) ? (
        <section className="card space-y-4 p-5">
          <h2 className="font-bold">Clinic queue</h2>
          <label className="flex items-start gap-3">
            <input type="checkbox" name="clinicQueueEnabled" defaultChecked={initial.clinicQueueEnabled} className="mt-1 size-5 accent-brand" />
            <span>
              <span className="block font-semibold">Run a live queue for 1:1 appointments</span>
              <span className="text-sm text-muted">
                Confirmed patients get a ticket per doctor per day and a live wait on their booking link. Adds a Clinic queue
                page for the desk, and optional WhatsApp ticket, turn and follow-up messages.
              </span>
            </span>
          </label>
        </section>
      ) : <PlanLock feature="Clinic queue" team />}

      <section className="card space-y-4 p-5">
        <h2 className="font-bold">Booking rules</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="minNoticeHours">Minimum notice (hours)</label>
            <input className="field" id="minNoticeHours" name="minNoticeHours" type="number" min={0} step={0.5} defaultValue={initial.minNoticeHours} />
          </div>
          <div>
            <label className="label" htmlFor="bookingWindowDays">Book up to (days ahead)</label>
            <input className="field" id="bookingWindowDays" name="bookingWindowDays" type="number" min={1} max={365} defaultValue={initial.bookingWindowDays} />
          </div>
          <div>
            <label className="label" htmlFor="slotIncrementMinutes">Start times every</label>
            <select className="field" id="slotIncrementMinutes" name="slotIncrementMinutes" defaultValue={initial.slotIncrementMinutes}>
              {[10, 15, 20, 30, 45, 60].map((m) => (
                <option key={m} value={m}>{m} minutes</option>
              ))}
            </select>
          </div>
        </div>
        <div className="rounded-[12px] bg-canvas p-4">
          <label className="flex items-start gap-3">
            <input type="checkbox" name="fridayBreakEnabled" defaultChecked={initial.fridayBreakEnabled} className="mt-1 size-5 accent-brand" />
            <span>
              <span className="block font-semibold">Friday prayer break</span>
              <span className="text-sm text-muted">No bookings during Jumu&apos;ah.</span>
            </span>
          </label>
          <div className="mt-3 flex items-center gap-2 pl-8">
            <input className="field w-36" name="fridayBreakStart" type="time" defaultValue={initial.fridayBreakStart} aria-label="Break starts" />
            <span className="text-muted">to</span>
            <input className="field w-36" name="fridayBreakEnd" type="time" defaultValue={initial.fridayBreakEnd} aria-label="Break ends" />
          </div>
        </div>
      </section>

      <FormStatus state={state} />
      <SubmitButton>Save settings</SubmitButton>
    </form>
  );
}
