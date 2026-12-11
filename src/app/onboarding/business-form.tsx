"use client";

import { useActionState, useEffect, useState } from "react";
import { createBusiness } from "../(auth)/actions";
import { FormError } from "@/components/form-error";
import { SubmitButton } from "@/components/submit-button";
import { TimeZoneSelect } from "@/components/time-zone-select";
import { guessCountry, type CountryOption } from "@/lib/countries";
import { slugify } from "@/lib/slug";

export function BusinessForm({
  countries,
  zones,
  examples,
  initialCountry,
}: {
  countries: CountryOption[];
  zones: string[];
  examples: Record<string, string>;
  initialCountry: string | null;
}) {
  const [state, action] = useActionState(createBusiness, undefined);
  const [name, setName] = useState(state?.fields?.name ?? "");
  const [slug, setSlug] = useState(state?.fields?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(false);
  const shownSlug = slugTouched ? slug : slugify(name);
  const [country, setCountry] = useState(state?.fields?.country ?? initialCountry ?? "US");
  const [timezone, setTimezone] = useState(state?.fields?.timezone ?? "");

  // Guess from the browser once, unless the server already knew or the owner picked.
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    /* eslint-disable react-hooks/set-state-in-effect */
    if (!state?.fields?.country && !initialCountry) {
      const guess = guessCountry(tz, navigator.language);
      if (guess) setCountry(guess);
    }
    if (!state?.fields?.timezone && zones.includes(tz)) setTimezone(tz);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [initialCountry, state?.fields?.country, state?.fields?.timezone, zones]);

  const info = countries.find((c) => c.code === country);
  const shownTz = timezone || info?.timezone || "UTC";
  const phoneFirst = info?.contact !== "email";

  return (
    <form action={action} className="space-y-4">
      <FormError message={state?.error} />
      <div>
        <label className="label" htmlFor="name">Business name</label>
        <input className="field" id="name" name="name" required placeholder="e.g. Glow Studio" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="slug">Your booking link</label>
        <div className="flex items-center rounded-[10px] border border-line bg-surface focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
          <span className="pl-3.5 text-muted">calbuz.com/</span>
          <input
            className="w-full bg-transparent py-2.5 pr-3.5 text-[16px] outline-none"
            id="slug"
            name="slug"
            value={shownSlug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(slugify(e.target.value));
            }}
          />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="country">Country</label>
          <select
            className="field"
            id="country"
            name="country"
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              const next = countries.find((c) => c.code === e.target.value);
              if (next?.timezone) setTimezone(next.timezone);
            }}
          >
            {countries.map((c) => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
          </select>
          <p className="hint">Sets your currency ({info?.currency ?? "USD"}) and public holidays.</p>
        </div>
        <div>
          <label className="label" htmlFor="timezone">Time zone</label>
          <TimeZoneSelect zones={zones} id="timezone" name="timezone" value={shownTz} onChange={setTimezone} />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="whatsapp">
          {phoneFirst ? "Your WhatsApp number" : "Your mobile number"}
          {phoneFirst ? null : <span className="font-normal text-muted"> (optional)</span>}
        </label>
        <input
          className="field"
          id="whatsapp"
          name="whatsapp"
          type="tel"
          inputMode="tel"
          required={phoneFirst}
          placeholder={examples[country] ?? ""}
          defaultValue={state?.fields?.whatsapp}
        />
        <p className="hint">
          {phoneFirst
            ? "Clients message you here. Works with WhatsApp or WhatsApp Business."
            : "Clients can tap to WhatsApp you. Booking emails go to your account email."}
        </p>
      </div>
      <div>
        <label className="label" htmlFor="address">Address <span className="font-normal text-muted">(optional)</span></label>
        <input className="field" id="address" name="address" placeholder="Street, area, city" defaultValue={state?.fields?.address} />
      </div>
      <SubmitButton pendingText="Setting up…">Create my booking page</SubmitButton>
    </form>
  );
}
