"use client";

import { useActionState } from "react";
import { saveTemplate } from "../../actions";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";

export function TemplateForm({
  templateKey,
  language,
  body,
  isCustom,
  label,
  who,
  preview,
}: {
  templateKey: string;
  language: string;
  body: string;
  isCustom: boolean;
  label: string;
  who: string;
  preview: string;
}) {
  const [state, action] = useActionState(saveTemplate, undefined);
  return (
    <form action={action} className="card space-y-3 p-5">
      <input type="hidden" name="key" value={templateKey} />
      <input type="hidden" name="language" value={language} />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-bold">{label}</h3>
        <span className="text-xs font-semibold text-muted">{who}</span>
      </div>
      <textarea
        className={`field min-h-20 ${language === "ur" ? "urdu" : ""}`}
        dir={language === "ur" ? "rtl" : "ltr"}
        name="body"
        defaultValue={body}
        maxLength={1000}
        aria-label={label}
      />
      <p className={`rounded-[10px] bg-whatsapp/15 px-3 py-2 text-sm ${language === "ur" ? "urdu text-right" : ""}`}>{preview}</p>
      <FormStatus state={state} />
      <div className="flex gap-2">
        <SubmitButton className="btn-primary btn-sm">Save</SubmitButton>
        {isCustom ? (
          <button type="submit" name="reset" value="1" className="btn-ghost btn-sm">
            Reset to default
          </button>
        ) : null}
      </div>
    </form>
  );
}
