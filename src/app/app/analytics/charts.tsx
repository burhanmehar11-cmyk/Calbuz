"use client";

import { useState } from "react";

/** Clean axis maximum and ticks: 1, 2 or 5 × 10^k steps, four intervals. */
function niceTicks(max: number) {
  if (max <= 0) return [0, 1];
  const rough = max / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? pow * 10;
  const ticks: number[] = [];
  for (let v = 0; v <= max + step * 0.001 || ticks.length < 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

const fmt = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}K` : n.toLocaleString("en-US"));

export interface Column {
  key: string;
  label: string; // axis label (may be blank to thin the axis)
  title: string; // tooltip heading
  value: number;
}

/** Single-series column chart. One hue, no legend; hover or focus shows the value. */
export function ColumnChart({
  data,
  unit,
  height = 220,
  labelCap = false,
}: {
  data: Column[];
  unit: [string, string];
  height?: number;
  /** Print the value on each column's cap (only for short series). */
  labelCap?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(0, ...data.map((d) => d.value));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1];
  const name = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? unit[0] : unit[1]}`;

  return (
    <div>
      <div className="flex" style={{ height }}>
        {/* y axis */}
        <div className="relative w-9 shrink-0">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute right-2 translate-y-1/2 text-[11px] tabular-nums text-muted"
              style={{ bottom: `${(t / top) * 100}%` }}
            >
              {fmt(t)}
            </span>
          ))}
        </div>
        <div className="relative flex-1" onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <div
              key={t}
              className={`absolute inset-x-0 h-px ${t === 0 ? "bg-[#c7d0dc]" : "bg-line/80"}`}
              style={{ bottom: `${(t / top) * 100}%` }}
            />
          ))}
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {data.map((d, i) => (
              <div
                key={d.key}
                tabIndex={0}
                aria-label={`${d.title}: ${name(d.value)}`}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="relative flex h-full flex-1 cursor-default items-end justify-center outline-none"
              >
                {hover === i ? <div className="absolute inset-0 rounded-[6px] bg-tint/70" /> : null}
                <div
                  className={`relative w-full max-w-6 rounded-t-[4px] transition-colors ${
                    hover === null || hover === i ? "bg-brand" : "bg-brand/45"
                  }`}
                  style={{ height: d.value > 0 ? `max(2px, ${(d.value / top) * 100}%)` : 0 }}
                >
                  {labelCap && d.value > 0 ? (
                    <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[11px] font-bold tabular-nums text-ink">
                      {d.value}
                    </span>
                  ) : null}
                </div>
                {hover === i ? (
                  <div
                    role="tooltip"
                    className="pointer-events-none absolute bottom-full z-20 mb-1 whitespace-nowrap rounded-[10px] bg-ink px-3 py-2 text-xs text-white shadow-lg"
                    style={{
                      left: i > data.length * 0.75 ? "auto" : i < data.length * 0.25 ? 0 : "50%",
                      right: i > data.length * 0.75 ? 0 : "auto",
                      transform: i >= data.length * 0.25 && i <= data.length * 0.75 ? "translateX(-50%)" : undefined,
                    }}
                  >
                    <span className="block font-semibold text-white/70">{d.title}</span>
                    <span className="block text-sm font-bold">{name(d.value)}</span>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
      {/* x axis */}
      <div className="ml-9 mt-2 flex gap-[2px]">
        {data.map((d) => (
          <span key={d.key} className="flex-1 truncate text-center text-[11px] text-muted">
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Ranked horizontal bars with the value at each bar's tip. */
export function BarList({ rows, unit }: { rows: { label: string; value: number; note?: string }[]; unit: [string, string] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} title={r.note ? `${r.label}: ${r.note}` : undefined}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-semibold text-ink">{r.label}</span>
            {r.note ? <span className="shrink-0 text-xs text-muted">{r.note}</span> : null}
          </div>
          <div className="flex items-center gap-2">
            <div className="h-3 flex-1">
              <div
                className="h-full rounded-r-[4px] bg-brand"
                style={{ width: r.value > 0 ? `max(2px, ${(r.value / max) * 100}%)` : 0 }}
                aria-hidden
              />
            </div>
            <span className="w-16 shrink-0 text-right text-sm font-bold tabular-nums text-ink">
              {r.value.toLocaleString("en-US")}
              <span className="sr-only"> {r.value === 1 ? unit[0] : unit[1]}</span>
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
