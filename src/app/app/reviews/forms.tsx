"use client";

import { useActionState } from "react";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { SubmitButton } from "@/components/submit-button";
import type { ReviewSettings } from "@/db/schema";
import { MAX_REPLY } from "@/lib/reviews";
import { answerReview, saveReviewSettings } from "./actions";

export function ReviewSettingsForm({ settings }: { settings: ReviewSettings }) {
  const [state, action, pending] = useActionState(saveReviewSettings, undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="space-y-5" data-testid="review-settings">
      <fieldset>
        <legend className="label">When does a new review show on your booking page?</legend>
        <div className="mt-1.5 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
          <label className="flex items-center gap-2"><input type="radio" name="when" value="at-once" defaultChecked={!settings.checkFirst} className="size-4 accent-brand" /> Right away</label>
          <label className="flex items-center gap-2"><input type="radio" name="when" value="checked" defaultChecked={settings.checkFirst} className="size-4 accent-brand" /> After I’ve checked it</label>
        </div>
      </fieldset>
      <label className="flex items-start gap-2.5 text-[15px]">
        <input type="checkbox" name="ask" defaultChecked={settings.ask} className="mt-1 size-4 accent-brand" />
        <span>
          Ask clients by email
          <span className="block text-sm text-muted">Within a day of their visit, at most once in 90 days, and not for a year after they’ve left a review. If you send a follow-up email, it asks there instead.</span>
        </span>
      </label>
      <div className="max-w-xl">
        <label className="label" htmlFor="review-link">Your page on Google or another site <span className="font-normal text-muted">(optional)</span></label>
        <input id="review-link" className="field" name="link" type="url" inputMode="url" maxLength={500} defaultValue={settings.link ?? ""} placeholder="https://g.page/r/…/review" />
        <p className="hint mt-1.5">Everyone who leaves a review here is asked to say it there too, with a button that copies their words.</p>
      </div>
      <FormStatus state={state} />
      <SubmitButton className="btn-primary" busy={pending}>Save</SubmitButton>
    </form>
  );
}

export function ReplyForm({ id, reply }: { id: string; reply: string | null }) {
  const [state, action, pending] = useActionState(answerReview.bind(null, id), undefined);
  return (
    <form action={action} onSubmit={keepFields(action)} className="mt-3 max-w-2xl space-y-3">
      <label className="label block">
        Your reply
        <textarea className="field min-h-20" name="reply" maxLength={MAX_REPLY} required={!reply} defaultValue={reply ?? ""} />
      </label>
      <p className="hint">{reply ? "Empty the box to take your reply back." : "Everyone can read it under the review. The client gets it by email too."}</p>
      <FormStatus state={state?.error ? state : undefined} />
      <SubmitButton className="btn-secondary btn-sm" busy={pending}>{reply ? "Save reply" : "Reply"}</SubmitButton>
    </form>
  );
}
