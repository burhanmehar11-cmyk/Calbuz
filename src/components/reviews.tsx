"use client";

import { useT } from "@/components/lang";
import { ShowMore } from "@/components/show-more";
import { Stars } from "@/components/stars";
import type { Rating } from "@/lib/reviews";
import type { T } from "@/lib/i18n";
import type { PublicReviews } from "@/server/reviews";

/** "★★★★★ 4.8 · 23 reviews", a link to the reviews themselves. */
export function RatingLine({ rating, href }: { rating: Rating; href: string }) {
  const t = useT();
  return (
    <a href={href} className="inline-flex flex-wrap items-center gap-x-2 text-[15px] hover:underline" data-testid="rating-line">
      <Stars rating={rating.average} />
      <span><strong>{rating.average.toFixed(1)}</strong> <span className="text-muted">· {t.n(rating.count, "{n} review", "{n} reviews")}</span></span>
    </a>
  );
}

const FIRST = 3;

const others = (t: T, { notShown, starsOnly }: Rating) =>
  [
    starsOnly ? t.n(starsOnly, "{n} gave stars without words.", "{n} gave stars without words.") : "",
    notShown ? t.n(notShown, "{n} isn’t shown, but it counts in the stars.", "{n} aren’t shown, but they count in the stars.") : "",
  ].filter(Boolean).join(" ");

/** The reviews on a business's own page. It says where they come from, and when some aren't shown. */
export function ReviewsSection({ data: { rating, list }, business }: { data: PublicReviews; business: { name: string; timezone: string } }) {
  const t = useT();
  const card = (r: PublicReviews["list"][number]) => (
    <li key={r.id} className="card p-4" data-testid="review">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="font-bold wrap-anywhere">{r.name}</p>
        <Stars rating={r.rating} size={15} />
      </div>
      <p className="text-sm text-muted">{r.service} · {t.month(r.visit, business.timezone)}</p>
      <ShowMore text={r.body} lines={5} className="mt-2 wrap-anywhere" />
      {r.reply ? (
        <div className="mt-3 border-s-2 border-line ps-3">
          <p className="text-sm font-semibold">{t("{name} replied", { name: business.name })}</p>
          <ShowMore text={r.reply} lines={4} className="mt-0.5 wrap-anywhere" />
        </div>
      ) : null}
    </li>
  );
  return (
    <section id="reviews" className="mt-8 scroll-mt-6" data-testid="reviews">
      <h2 className="text-lg font-bold">{t("Reviews")}</h2>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5"><Stars rating={rating.average} size={20} /> <strong className="text-lg">{rating.average.toFixed(1)}</strong> <span className="text-[15px] text-muted">{t.n(rating.count, "from {n} review", "from {n} reviews")}</span></p>
      <p className="mt-1.5 text-sm text-muted">{t("Only people who had a booking here can leave one.")} {others(t, rating)}</p>
      {list.length ? <ul className="mt-4 space-y-3">{list.slice(0, FIRST).map(card)}</ul> : null}
      {list.length > FIRST ? (
        <details className="group mt-3">
          <summary className="btn-secondary btn-sm w-max cursor-pointer list-none group-open:hidden [&::-webkit-details-marker]:hidden">{t.n(list.length - FIRST, "Show {n} more", "Show {n} more")}</summary>
          <ul className="space-y-3">{list.slice(FIRST).map(card)}</ul>
        </details>
      ) : null}
    </section>
  );
}
