"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import { upgradeUrl } from "@/lib/access";
import { LANG_ENGLISH, LANG_NAMES, LANGS, type Lang } from "@/lib/i18n";
import { saveLanguages } from "./actions";

const label = (l: Lang) => (l === "en" ? LANG_NAMES[l] : `${LANG_ENGLISH[l]} · ${LANG_NAMES[l]}`);

export function LanguagesForm({ languages, pro }: { languages: Lang[]; pro: boolean }) {
  const [state, action, pending] = useActionState(saveLanguages, undefined);
  const [main, setMain] = useState(languages[0]);
  return (
    <form action={action} onSubmit={keepFields(action)} className="mt-5 max-w-xl space-y-5">
      <div>
        <label className="label" htmlFor="main">Main language</label>
        <select className="field" id="main" name="main" value={main} onChange={(e) => setMain(e.target.value as Lang)}>
          {LANGS.map((l) => <option key={l} value={l}>{label(l)}</option>)}
        </select>
        <p className="hint">Clients see this one unless they choose another.</p>
      </div>
      {pro ? (
        <fieldset>
          <legend className="label">More languages</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {LANGS.filter((l) => l !== main).map((l) => (
              <label key={l} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-line px-3 text-[15px]">
                <input type="checkbox" name="more" value={l} defaultChecked={languages.includes(l)} className="size-5 accent-brand" />
                {label(l)}
              </label>
            ))}
          </div>
          <p className="hint">Visitors get a language menu on your page. It opens in the language of their phone or computer when you offer it.</p>
        </fieldset>
      ) : (
        <p className="rounded-xl bg-tint p-4 text-sm">
          With Pro you can offer several languages, and visitors choose theirs. <Link className="font-semibold text-brand underline" href={upgradeUrl("pro")}>View Pro plan</Link>
        </p>
      )}
      <FormStatus state={state} />
      <SubmitButton className="btn-primary" busy={pending}>Save</SubmitButton>
    </form>
  );
}
