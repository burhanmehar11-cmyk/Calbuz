import { PROFILES } from "@/lib/brand-profiles";

/** Trustpilot's green star, drawn plainly. */
function StarMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" rx="5" fill="#00B67A" />
      <path d="M12 4.8l2.1 4.6 5 .5-3.8 3.3 1.1 4.9L12 15.6l-4.4 2.5 1.1-4.9L4.9 9.9l5-.5z" fill="#fff" />
    </svg>
  );
}

/** Product Hunt's orange P, drawn plainly. */
function HuntMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#DA552F" />
      <path d="M9.5 6.8h3.8a3.3 3.3 0 010 6.6h-1.6v3.8H9.5z M11.7 8.9v2.4h1.6a1.2 1.2 0 000-2.4z" fill="#fff" fillRule="evenodd" />
    </svg>
  );
}

const pill =
  "inline-flex items-center gap-2.5 rounded-full border border-line bg-surface py-1.5 pl-1.5 pr-4 text-sm shadow-[0_1px_2px_rgb(14_15_23/0.04)] transition-colors hover:border-brand focus-visible:outline-2 focus-visible:outline-brand";

/** Small links to our Trustpilot and Product Hunt pages, for the hero. */
export function ReviewBadges() {
  return (
    <div className="flex flex-wrap gap-2.5" data-testid="review-badges">
      <a href={PROFILES.trustpilotWrite} target="_blank" rel="noopener" className={pill}>
        <StarMark />
        <span className="leading-tight">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted">Review us on</span>
          <span className="font-bold text-ink">Trustpilot</span>
        </span>
      </a>
      <a href={PROFILES.productHuntWrite} target="_blank" rel="noopener" className={pill}>
        <HuntMark />
        <span className="leading-tight">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted">Review us on</span>
          <span className="font-bold text-ink">Product Hunt</span>
        </span>
      </a>
    </div>
  );
}

/** "Using CalBuz? Tell others": review on Trustpilot, review on Product Hunt. */
export function ReviewCallout() {
  return (
    <section aria-labelledby="reviews-title" className="mx-auto max-w-6xl px-5 py-16" data-testid="review-callout">
      <div className="grid items-center gap-6 rounded-[24px] border border-line bg-surface p-7 sm:p-10 lg:grid-cols-[1fr_auto]">
        <div>
          <h2 id="reviews-title" className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[34px]">
            Using CalBuz? Tell other business owners
          </h2>
          <p className="mt-3 max-w-xl text-muted">
            We’re new and every honest review helps someone choose. Share what works and what we should fix, on Trustpilot or Product Hunt.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <a href={PROFILES.trustpilotWrite} target="_blank" rel="noopener" className="btn-secondary h-13 gap-2.5 whitespace-nowrap px-5">
            <StarMark /> Review on Trustpilot
          </a>
          <a href={PROFILES.productHuntWrite} target="_blank" rel="noopener" className="btn-secondary h-13 gap-2.5 whitespace-nowrap px-5">
            <HuntMark /> Review on Product Hunt
          </a>
        </div>
      </div>
    </section>
  );
}

export { StarMark, HuntMark };
