"use client";
import { useActionState, useState, useTransition } from "react";
import { FormError } from "@/components/form-error";
import { SubmitButton } from "@/components/submit-button";
import { slugify } from "@/lib/slug";
import { createBrand, type BrandState } from "./actions";

export function BrandForm() {
  const [state, action] = useActionState<BrandState, FormData>(createBrand, undefined);
  const [pending, start] = useTransition();
  const [name, setName] = useState(state?.fields?.name ?? "");
  const [slug, setSlug] = useState(state?.fields?.slug ?? "");
  const [touched, setTouched] = useState(false);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(() => action(fd));
      }}
    >
      <FormError message={state?.error} />
      <div>
        <label className="label" htmlFor="brand-name">Brand name</label>
        <input className="field" id="brand-name" name="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="brand-slug">Booking link</label>
        <div className="flex items-center rounded-[10px] border border-line bg-surface focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
          <span className="pl-3.5 text-muted">calbuz.com/</span>
          <input
            className="w-full bg-transparent py-2.5 pr-3.5 text-[16px] outline-none"
            id="brand-slug"
            name="slug"
            maxLength={48}
            value={touched ? slug : slugify(name)}
            onChange={(e) => { setTouched(true); setSlug(e.target.value); }}
          />
        </div>
      </div>
      <SubmitButton className="btn-primary btn-sm" busy={pending}>Add brand</SubmitButton>
    </form>
  );
}
