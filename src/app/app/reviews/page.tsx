import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { Eye, EyeOff, MessageSquareHeart } from "lucide-react";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import { Stars } from "@/components/stars";
import { SubmitButton } from "@/components/submit-button";
import { hasPro } from "@/lib/access";
import { formatDate } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { bookingPageUrl } from "@/server/messages";
import { ratingsByPerson, reviewsFor } from "@/server/reviews";
import { setReviewShown, turnReviews } from "./actions";
import { ReplyForm, ReviewSettingsForm } from "./forms";

export const metadata: Metadata = { title: "Reviews" };

const STATUS = {
  new: { label: "Check it", look: "bg-accent/20 text-ink" },
  shown: { label: "On your page", look: "bg-success/10 text-success" },
  hidden: { label: "Hidden", look: "bg-line text-ink" },
};

async function Reviews() {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return <PlanLock feature="Reviews from your clients on your booking page" />;
  await io();
  const [{ rating, rows }, people] = await Promise.all([reviewsFor(business.id), ratingsByPerson(business.id)]);
  const settings = business.reviews;

  return (
    <div className="space-y-6">
      {settings ? null : (
        <section className="card p-6" data-testid="reviews-off">
          <h2 className="flex items-center gap-2 text-lg font-bold"><MessageSquareHeart size={20} className="text-brand" aria-hidden /> Let your clients speak for you</h2>
          <p className="mt-2 max-w-2xl text-[15px] text-muted">
            After a visit, clients can give stars and write a few words on their booking page. New visitors see the stars at the top of your
            booking page and can read what others said. Only people who had a booking with you can leave a review.
          </p>
          <form action={turnReviews.bind(null, true)} className="mt-4">
            <SubmitButton className="btn-primary" pendingText="Turning on…">Turn on reviews</SubmitButton>
          </form>
          {rating ? <p className="mt-3 text-sm text-muted">The reviews you already have are kept. They show again when you turn this on.</p> : null}
        </section>
      )}

      {rating ? (
        <section className="card flex flex-wrap items-center gap-x-8 gap-y-4 p-5" data-testid="rating-summary">
          <div className="flex items-center gap-4">
            <p className="text-4xl font-bold tracking-[-0.02em]">{rating.average.toFixed(1)}</p>
            <div>
              <Stars rating={rating.average} size={20} />
              <p className="mt-0.5 text-sm text-muted">
                {rating.count === 1 ? "1 review" : `${rating.count} reviews`}{rating.notShown ? `, ${rating.notShown} not on your page` : ""}
              </p>
            </div>
          </div>
          {people.length > 1 ? (
            <ul className="flex flex-wrap gap-x-6 gap-y-1 text-[15px]" data-testid="rating-people">
              {people.map((p) => <li key={p.id}><span className="font-semibold">{p.name}</span> <span className="text-muted">{p.average.toFixed(1)} from {p.count}</span></li>)}
            </ul>
          ) : null}
        </section>
      ) : null}

      {settings || rows.length ? (
        <section className="card p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
            <h2 className="font-bold">What clients said</h2>
            {settings && rows.length ? <a href={`${bookingPageUrl(business)}#reviews`} target="_blank" rel="noreferrer" className="text-sm font-semibold text-brand hover:underline">See them on your page</a> : null}
          </div>
          {rows.length === 0 ? (
            <p className="p-5 text-[15px] text-muted">No reviews yet. {settings?.ask ? "We ask your clients by email within a day of their visit." : "Clients can leave one from their booking link after a visit."} You can also ask on WhatsApp, from a past visit under Bookings.</p>
          ) : (
            <ul className="divide-y divide-line" data-testid="review-rows">
              {rows.map(({ review: r, code, visit, service, person, client }) => (
                <li key={r.id} className="p-5" data-testid="review-row">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <Stars rating={r.rating} size={18} />
                    <p className="font-bold wrap-anywhere">{r.name}</p>
                    <span className={`badge ${STATUS[r.status].look}`}>{STATUS[r.status].label}</span>
                    <span className="ml-auto text-sm text-muted">{formatDate(r.createdAt, business.timezone)}</span>
                  </div>
                  {r.body ? <p className="mt-2 max-w-2xl whitespace-pre-line text-[15px] wrap-anywhere">{r.body}</p> : <p className="mt-2 text-[15px] text-muted">Stars only, without words. They count, but aren’t listed on your page.</p>}
                  <p className="mt-1.5 text-sm text-muted">{client} · {service}{person ? ` with ${person}` : ""} · {formatDate(visit, business.timezone)} · #{code}</p>
                  {r.reply ? (
                    <div className="mt-3 border-l-2 border-line pl-3 text-[15px]">
                      <p className="text-sm font-semibold">You replied</p>
                      <p className="mt-0.5 whitespace-pre-line text-muted wrap-anywhere">{r.reply}</p>
                    </div>
                  ) : null}
                  <div className="mt-3 flex flex-wrap items-start gap-2">
                    {r.status !== "shown" ? (
                      <form action={setReviewShown.bind(null, r.id, true)}>
                        <SubmitButton className="btn-secondary btn-sm"><Eye size={15} aria-hidden /> Show it</SubmitButton>
                      </form>
                    ) : null}
                    {r.status !== "hidden" ? (
                      <form action={setReviewShown.bind(null, r.id, false)}>
                        <ConfirmButton className="btn-ghost btn-sm" message="Hide this review? Its stars still count, and your page says that one review isn’t shown."><EyeOff size={15} aria-hidden /> Hide it</ConfirmButton>
                      </form>
                    ) : null}
                    {/* A saved reply closes the form again. */}
                    <details key={r.reply ?? ""} className="open:basis-full">
                      <summary className="btn-ghost btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">{r.reply ? "Change your reply" : "Reply"}</summary>
                      <ReplyForm id={r.id} reply={r.reply} />
                    </details>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {settings ? (
        <section className="card p-5">
          <h2 className="mb-4 font-bold">How reviews work</h2>
          <ReviewSettingsForm settings={settings} />
          <div className="mt-6 border-t border-line pt-4 text-sm text-muted">
            <p className="max-w-2xl">
              Hide a review only when it’s rude, private or not about your business. If it’s just a bad one, answer it instead. The stars on your
              page count every review, hidden ones too, and your page says how many aren’t shown, so that nobody is misled.
            </p>
            <form action={turnReviews.bind(null, false)} className="mt-3">
              <ConfirmButton className="btn-ghost btn-sm -ml-3 text-alert" message="Turn off reviews? They leave your booking page, and clients can’t write new ones. Nothing is deleted.">Turn off reviews</ConfirmButton>
            </form>
          </div>
        </section>
      ) : null}
    </div>
  );
}

export default function ReviewsPage() {
  return (
    <>
      <PageHeader title="Reviews" subtitle="What clients say about their visits." />
      <Suspense fallback={<PageSkeleton />}>
        <Reviews />
      </Suspense>
    </>
  );
}
