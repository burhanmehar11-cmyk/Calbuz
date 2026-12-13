import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleDashed, Clock3, Info, PlugZap, XCircle } from "lucide-react";
import { RANGE_PRESETS, type ReportRange } from "@/lib/admin-range";

/** Shared building blocks for the admin console. Status always pairs colour with an icon and words. */

export type Tone = "good" | "warn" | "bad" | "info" | "neutral";

const TONE_CLASS: Record<Tone, string> = {
  good: "bg-success/12 text-success",
  warn: "bg-accent/18 text-ink",
  bad: "bg-alert/12 text-alert",
  info: "bg-tint text-brand",
  neutral: "bg-line/70 text-muted",
};
const TONE_ICON: Record<Tone, typeof CheckCircle2> = {
  good: CheckCircle2,
  warn: AlertTriangle,
  bad: XCircle,
  info: Info,
  neutral: CircleDashed,
};

export function Pill({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  const Icon = TONE_ICON[tone];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-[8px] px-2 py-0.5 text-[12px] font-bold ${TONE_CLASS[tone]}`}>
      <Icon size={12} aria-hidden />
      {children}
    </span>
  );
}

export function resultTone(result: string): Tone {
  return result === "ok" ? "good" : result === "failed" ? "bad" : result === "denied" ? "bad" : result === "pending" ? "warn" : "neutral";
}

export function Panel({
  title,
  action,
  children,
  className = "",
  pad = true,
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  pad?: boolean;
}) {
  return (
    <section className={`overflow-hidden rounded-[20px] border border-line bg-surface ${className}`}>
      {title ? (
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
          <h2 className="text-[17px] font-bold">{title}</h2>
          {action}
        </div>
      ) : null}
      <div className={pad ? "px-5 pb-5" : ""}>{children}</div>
    </section>
  );
}

export function Stat({
  label,
  value,
  sub,
  href,
  icon: Icon,
}: {
  label: string;
  value: React.ReactNode;
  sub: React.ReactNode;
  href?: string;
  icon?: typeof CheckCircle2;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-bold text-muted">{label}</p>
        {Icon ? <Icon size={17} className="text-muted" aria-hidden /> : null}
      </div>
      <p className="mt-2 font-mono text-[30px] font-medium leading-none tracking-tight tabular-nums text-ink">{value}</p>
      <p className="mt-2 text-[13px] text-muted">{sub}</p>
    </>
  );
  const cls = "block rounded-[20px] border border-line bg-surface p-5";
  return href ? (
    <Link href={href} className={`${cls} transition-colors hover:border-brand/50`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** For a source CalBuz doesn't have yet: says so, and why, instead of showing a number. */
export function NotConnected({ what, why }: { what: string; why: string }) {
  return (
    <div className="flex items-start gap-3 rounded-[14px] border border-dashed border-edge/60 bg-canvas p-4">
      <PlugZap size={18} className="mt-0.5 shrink-0 text-muted" aria-hidden />
      <div>
        <p className="font-bold text-ink">{what}: Not connected</p>
        <p className="mt-0.5 text-sm text-muted">{why}</p>
      </div>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-5 py-8 text-center text-sm text-muted">{children}</p>;
}

export function KV({ rows }: { rows: [React.ReactNode, React.ReactNode][] }) {
  return (
    <dl className="divide-y divide-line">
      {rows.map(([k, v], i) => (
        <div key={i} className="flex items-center justify-between gap-4 py-2.5 text-[14px]">
          <dt className="text-muted">{k}</dt>
          <dd className="text-right font-medium text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Mono({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <span className="font-mono text-[13px] tabular-nums" title={title}>
      {children}
    </span>
  );
}

const utcFmt = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});
const utcDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "11 Dec, 11:42:11" in UTC; the column header says UTC. */
export function utc(at: Date | string | null | undefined): string {
  if (!at) return "—";
  return utcFmt.format(new Date(at)).replace(",", "");
}
export function utcDay(at: Date | string | null | undefined): string {
  return at ? utcDate.format(new Date(at)) : "—";
}
export function localTime(at: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: tz }).format(at);
}

export function ago(at: Date | string | null | undefined, now = new Date()): string {
  if (!at) return "never";
  const s = Math.max(0, Math.round((now.getTime() - new Date(at).getTime()) / 1000));
  if (s < 90) return `${s}s ago`;
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 172_800) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86_400)} days ago`;
}

export function Freshness({ now }: { now: Date }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Clock3 size={13} aria-hidden /> Updated {utc(now)} UTC
    </span>
  );
}

/** Preset range chips. Keeps the other filters through `keep`. */
export function RangeChips({ range, base, keep = "", allTime = false }: { range: ReportRange; base: string; keep?: string; allTime?: boolean }) {
  return (
    <nav aria-label="Date range" className="flex flex-wrap items-center gap-1.5">
      {RANGE_PRESETS.map((p) => {
        const active = !allTime && range.preset === p.id;
        return (
          <Link
            key={p.id}
            href={`${base}?range=${p.id}${keep ? `&${keep}` : ""}`}
            aria-current={active ? "true" : undefined}
            className={`rounded-[10px] border px-2.5 py-1 text-[13px] font-bold ${
              active ? "border-brand bg-tint text-brand" : "border-line bg-surface text-muted hover:text-ink"
            }`}
          >
            {p.label}
          </Link>
        );
      })}
      <span className="ml-1 font-mono text-[12px] text-muted">{allTime ? "All dates" : range.label} · UTC</span>
    </nav>
  );
}

export function NextPage({ href }: { href: string | null }) {
  if (!href) return null;
  return (
    <div className="border-t border-line px-5 py-3 text-right">
      <Link href={href} className="text-sm font-bold text-brand">
        Older →
      </Link>
    </div>
  );
}

export const th = "px-4 py-2.5 text-left text-[12px] font-bold uppercase tracking-[0.06em] text-muted";
export const td = "px-4 py-2.5 align-top text-[14px]";
