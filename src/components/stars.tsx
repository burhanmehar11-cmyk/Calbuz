import { Star } from "lucide-react";

/** Stars out of five. Parts of a star show too, for an average. */
export function Stars({ rating, size = 16 }: { rating: number; size?: number }) {
  const row = (look: string) => (
    <span className="flex w-max gap-0.5">{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={size} className={`shrink-0 ${look}`} strokeWidth={1.5} />)}</span>
  );
  return (
    <span className="relative inline-block shrink-0 align-middle" role="img" aria-label={`${Number(rating.toFixed(1))} out of 5 stars`}>
      <span aria-hidden>
        {row("fill-line text-line")}
        <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${(rating / 5) * 100}%` }}>{row("fill-accent text-accent")}</span>
      </span>
    </span>
  );
}
