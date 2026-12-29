"use client";

import { useT } from "@/components/lang";
import { startTransition, useActionState, useState } from "react";
import { ExternalLink, Star } from "lucide-react";
import { ConfirmButton } from "@/components/confirm-button";
import { CopyButton } from "@/components/copy-button";
import { FormError } from "@/components/form-error";
import { Stars } from "@/components/stars";
import { SubmitButton } from "@/components/submit-button";
import type { Review } from "@/db/schema";
import { msg } from "@/lib/i18n";
import { MAX_REVIEW, MAX_REVIEW_NAME, placeName } from "@/lib/reviews";
import { removeReview, sendReview } from "./actions";

const WORDS = ["", msg("Poor"), msg("Fair"), msg("Good"), msg("Very good"), msg("Excellent")];

const WHERE_IT_IS: Record<Review["status"] | "off", string> = {
  shown: msg("Thank you! It’s on {business}’s booking page."),
  new: msg("Thank you! {business} looks at reviews before they show. Your stars count already."),
  hidden: msg("{business} doesn’t show it on its page. Your stars still count."),
  off: msg("{business} doesn’t show reviews right now."),
};

/** The client says how their visit was, and can change or delete it later. */
export function ReviewCard({ token, business, review, canWrite, checkFirst, link, suggestedName }: {
  token: string;
  business: string;
  review: { rating: number; body: string; name: string; status: Review["status"] | "off"; reply: string | null } | null;
  /** The visit is recent enough, and the business takes reviews. */
  canWrite: boolean;
  checkFirst: boolean;
  /** Somewhere else to leave one too. */
  link: string | null;
  suggestedName: string;
}) {
  const t = useT();
  const [state, action, pending] = useActionState(sendReview.bind(null, token), undefined);
  const [writing, setWriting] = useState(!review);
  const [rating, setRating] = useState(review?.rating ?? 0);

  if (writing)
    return (
      <form
        id="review"
        action={action}
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => action(fd));
        }}
        className="card mt-6 scroll-mt-6 space-y-4 p-5"
        data-testid="review-form"
      >
        <div>
          <h2 className="text-lg font-bold">{t("How was your visit?")}</h2>
          <p className="mt-0.5 text-sm text-muted">{t("Your review helps others choose {business}.", { business })}</p>
        </div>
        <fieldset>
          <legend className="sr-only">{t("Stars")}</legend>
          <div className="-ms-1.5 flex flex-wrap items-center">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className="cursor-pointer rounded-lg p-1.5 has-focus-visible:outline-2 has-focus-visible:outline-brand">
                <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only" />
                <Star size={32} strokeWidth={1.5} aria-hidden className={n <= rating ? "fill-accent text-accent" : "fill-line text-line"} />
                <span className="sr-only">{t.n(n, "{n} star", "{n} stars")}: {t(WORDS[n])}</span>
              </label>
            ))}
            <span className="ms-2 text-[15px] font-semibold" aria-hidden>{WORDS[rating] ? t(WORDS[rating]) : ""}</span>
          </div>
        </fieldset>
        <label className="label block">
          {t("What would you tell others?")} <span className="font-normal text-muted">{t("(optional)")}</span>
          <textarea className="field min-h-28" name="body" maxLength={MAX_REVIEW} defaultValue={review?.body} />
        </label>
        <label className="label block">
          {t("Name shown with it")}
          <input className="field" name="name" required maxLength={MAX_REVIEW_NAME} defaultValue={review?.name ?? suggestedName} autoComplete="off" />
        </label>
        <FormError message={state?.error} />
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton className="btn-primary" busy={pending} pendingText={t("Sending…")}>{review ? t("Save changes") : t("Send review")}</SubmitButton>
          {review ? <button type="button" className="btn-ghost btn-sm" onClick={() => setWriting(false)}>{t("Keep it as it was")}</button> : null}
        </div>
        <p className="text-sm text-muted">
          {checkFirst ? t("{business} looks at reviews before they show on its booking page.", { business }) : t("It shows on {business}’s booking page.", { business })} {t("You can change or delete it here.")}
        </p>
      </form>
    );

  if (!review) return null;
  const place = link && placeName(link);
  return (
    <section id="review" className="card mt-6 scroll-mt-6 p-5" data-testid="own-review">
      <h2 className="font-bold">{t("Your review")}</h2>
      <p className="mt-2 flex items-center gap-2"><Stars rating={review.rating} size={20} /> <span className="text-sm text-muted">{review.name}</span></p>
      {review.body ? <p className="mt-2 whitespace-pre-line text-[15px] wrap-anywhere" dir="auto">{review.body}</p> : null}
      {review.reply ? (
        <div className="mt-3 border-s-2 border-line ps-3 text-[15px]">
          <p className="text-sm font-semibold">{t("{business} replied", { business })}</p>
          <p className="mt-0.5 whitespace-pre-line text-muted wrap-anywhere" dir="auto">{review.reply}</p>
        </div>
      ) : null}
      <p className="mt-3 text-sm text-muted">{t(WHERE_IT_IS[review.status], { business })}</p>
      {place && canWrite ? (
        <div className="mt-4 rounded-[12px] bg-tint p-4" data-testid="review-elsewhere">
          <p className="text-[15px] font-semibold">{t("Would you say it on {place} too?", { place })}</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <a href={link} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">{t("Open {place}", { place })} <ExternalLink size={14} aria-hidden /></a>
            {review.body ? <CopyButton text={review.body} label={t("Copy my words")} /> : null}
          </div>
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
        {canWrite ? <button type="button" className="btn-secondary btn-sm" onClick={() => setWriting(true)}>{t("Change it")}</button> : null}
        <form action={removeReview.bind(null, token)}>
          <ConfirmButton className="btn-ghost btn-sm text-alert" message={t("Delete your review? Your stars and words are removed for good.")}>{t("Delete it")}</ConfirmButton>
        </form>
      </div>
    </section>
  );
}
