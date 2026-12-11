import type { Business } from "@/db/schema";

export function BusinessAvatar({ name, size = 56 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-brand font-bold text-on-brand"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

export function BusinessHeader({ business, compact = false }: { business: Business; compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <BusinessAvatar name={business.name} size={compact ? 40 : 56} />
      <div className="min-w-0">
        <p className={`${compact ? "text-base" : "text-xl"} truncate font-bold`}>{business.name}</p>
        {!compact && business.address ? <p className="truncate text-sm text-muted">{business.address}</p> : null}
      </div>
    </div>
  );
}
