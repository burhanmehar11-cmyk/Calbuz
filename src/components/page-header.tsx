export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[28px] font-bold tracking-[-0.01em]">{title}</h1>
        {subtitle ? <p className="mt-0.5 text-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-3">
      <div className="h-9 w-48 animate-pulse rounded-full bg-surface" />
      <div className="h-28 animate-pulse rounded-[12px] bg-surface" />
      <div className="h-28 animate-pulse rounded-[12px] bg-surface" />
    </div>
  );
}
