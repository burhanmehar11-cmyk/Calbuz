const STATUS = {
  open: { label: "Waiting for CalBuz", cls: "bg-accent/20 text-ink" },
  answered: { label: "Answered", cls: "bg-success/10 text-success" },
  closed: { label: "Closed", cls: "bg-canvas text-muted" },
} as const;

export function StatusBadge({ status, staff = false }: { status: keyof typeof STATUS; staff?: boolean }) {
  const s = STATUS[status];
  return <span className={`badge shrink-0 ${s.cls}`}>{staff && status === "open" ? "Needs reply" : staff && status === "answered" ? "Waiting for customer" : s.label}</span>;
}
