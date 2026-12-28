"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDaysToKey } from "@/lib/time";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** "2026-12-24" → "2026-12". */
export const monthOf = (key: string) => key.slice(0, 7);

/** Moves a "YYYY-MM" month by whole months. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** The last date key of a "YYYY-MM" month. */
export const monthEnd = (month: string) => addDaysToKey(`${shiftMonth(month, 1)}-01`, -1);

export const monthTitle = (month: string) =>
  new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T12:00:00Z`));

const longDate = (key: string) =>
  new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${key}T12:00:00Z`));

/** A month grid: open days are tinted, the chosen day is filled, today has a dot. Weeks start on Monday. */
export function MonthCalendar({
  month,
  open,
  full,
  selected,
  today,
  canPrev,
  canNext,
  loading,
  onMonth,
  onSelect,
}: {
  month: string;
  /** Date keys with at least one open time. */
  open: Set<string>;
  /** Date keys with classes that are all full. They can be chosen, to join the waiting list. */
  full?: Set<string>;
  selected: string | null;
  today: string;
  canPrev: boolean;
  canNext: boolean;
  loading: boolean;
  onMonth: (month: string) => void;
  onSelect: (date: string) => void;
}) {
  const [y, m] = month.split("-").map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const keys = Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);

  return (
    <div data-testid="month-calendar">
      <div className="mb-3 flex items-center justify-between gap-2">
        <button
          type="button"
          className="grid size-10 place-items-center rounded-full text-brand transition-colors hover:bg-tint disabled:text-muted/40 disabled:hover:bg-transparent"
          disabled={!canPrev}
          onClick={() => onMonth(shiftMonth(month, -1))}
          aria-label="Previous month"
        >
          <ChevronLeft size={20} aria-hidden />
        </button>
        <p className="text-[15px] font-semibold" aria-live="polite">
          {monthTitle(month)}
          {loading ? <span className="ml-2 inline-block size-2 animate-pulse rounded-full bg-brand align-middle" aria-hidden /> : null}
        </p>
        <button
          type="button"
          className="grid size-10 place-items-center rounded-full bg-tint text-brand transition-colors hover:bg-brand/15 disabled:bg-transparent disabled:text-muted/40"
          disabled={!canNext}
          onClick={() => onMonth(shiftMonth(month, 1))}
          aria-label="Next month"
        >
          <ChevronRight size={20} aria-hidden />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] font-semibold tracking-wide text-muted uppercase" aria-hidden>
        {WEEKDAYS.map((d) => (
          <span key={d} className="pb-2">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-1.5" role="listbox" aria-label="Dates">
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead${i}`} role="presentation" />
        ))}
        {keys.map((key) => {
          const isOpen = open.has(key);
          const isFull = !isOpen && !!full?.has(key);
          const active = key === selected;
          return (
            <div key={key} className="flex justify-center" role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={active}
                aria-label={`${longDate(key)}${isOpen ? "" : isFull ? ", full" : ", no times"}`}
                disabled={!isOpen && !isFull}
                onClick={() => onSelect(key)}
                className={`relative grid aspect-square w-full max-w-11 place-items-center rounded-full text-[15px] tabular-nums transition-colors ${
                  active
                    ? "bg-brand font-bold text-on-brand"
                    : isOpen
                      ? "bg-tint font-bold text-brand hover:bg-brand/15"
                      : isFull
                        ? "border border-dashed border-edge font-semibold text-muted hover:border-brand hover:text-brand"
                      : "text-muted/55"
                }`}
              >
                {Number(key.slice(8))}
                {key === today ? (
                  <span
                    className={`absolute bottom-1 size-1 rounded-full ${active ? "bg-on-brand" : isOpen ? "bg-brand" : "bg-muted/60"}`}
                    aria-hidden
                  />
                ) : null}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
