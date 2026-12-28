import Link from "next/link";

/** Underlined page tabs, Calendly style. Each tab is a link. */
export function Tabs({
  tabs,
  label,
  right,
}: {
  tabs: { href: string; label: string; active: boolean; count?: number }[];
  label: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4 border-b border-line">
      {/* One row to swipe on a phone. On a computer a long list wraps, so that no tab is out of sight. */}
      <nav aria-label={label} className="-mb-px flex gap-6 overflow-x-auto md:flex-wrap md:gap-y-2.5">
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={t.active ? "page" : undefined}
            className={`inline-flex shrink-0 items-center gap-2 border-b-[3px] pb-3 text-[15px] font-bold transition-colors ${
              t.active ? "border-brand text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {t.label}
            {t.count !== undefined && t.count > 0 ? (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] ${t.active ? "bg-brand text-on-brand" : "bg-line text-ink"}`}
              >
                {t.count}
              </span>
            ) : null}
          </Link>
        ))}
      </nav>
      {right ? <div className="hidden shrink-0 pb-2 sm:block">{right}</div> : null}
    </div>
  );
}
