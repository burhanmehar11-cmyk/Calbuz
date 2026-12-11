"use client";

import { useState } from "react";
import { Globe, MapPin } from "lucide-react";
import { formatTime } from "@/lib/time";

const BUSINESS_TZ = "Asia/Dubai";
const DAY = "2027-03-18";
// Dubai is UTC+4 all year, so slot instants are fixed. Plain UTC maths keeps
// this static page free of clock reads during prerendering.
const DAY_START_UTC = Date.UTC(2027, 2, 18) - 4 * 60 * 60_000;
const instantFor = (minutes: number) => new Date(DAY_START_UTC + minutes * 60_000);
const dateKeyIn = (instant: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
const SLOTS = [10 * 60, 11 * 60 + 30, 14 * 60, 16 * 60 + 30, 19 * 60];

const CITIES = [
  { name: "London", tz: "Europe/London" },
  { name: "Dubai", tz: "Asia/Dubai" },
  { name: "Karachi", tz: "Asia/Karachi" },
  { name: "New York", tz: "America/New_York" },
  { name: "Sydney", tz: "Australia/Sydney" },
  { name: "São Paulo", tz: "America/Sao_Paulo" },
];

function dayLabel(key: string) {
  if (key === DAY) return null;
  return key > DAY ? "next day" : "day before";
}

export function TimezoneDemo() {
  const [city, setCity] = useState(CITIES[0]);
  const [hour12, setHour12] = useState(true);

  return (
    <div className="rounded-[24px] border border-white/10 bg-white/5 p-5 backdrop-blur sm:p-7">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-white/70">
          <MapPin size={15} /> Visitor in
        </span>
        {CITIES.map((c) => (
          <button
            key={c.name}
            type="button"
            onClick={() => setCity(c)}
            aria-pressed={c.name === city.name}
            className={`rounded-full px-3.5 py-1.5 text-sm font-bold transition-all ${
              c.name === city.name ? "bg-white text-ink shadow-lg" : "bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      <div className="mt-5 overflow-hidden rounded-[18px] bg-white text-ink">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <div>
            <p className="text-xs font-semibold text-muted">Desert Physio · Dubai</p>
            <p className="font-bold">Thu, 18 Mar · 45 min assessment</p>
          </div>
          <button
            type="button"
            onClick={() => setHour12((h) => !h)}
            className="shrink-0 rounded-full border border-line px-3 py-1.5 text-xs font-bold text-ink hover:border-brand"
          >
            {hour12 ? "am/pm" : "24h"}
          </button>
        </div>
        <ul className="grid gap-2 p-5 sm:grid-cols-2">
          {SLOTS.map((m, i) => {
            const instant = instantFor(m);
            const local = formatTime(instant, city.tz, hour12);
            const label = dayLabel(dateKeyIn(instant, city.tz));
            return (
              <li
                key={`${city.name}-${m}-${hour12}`}
                className="flex animate-pop items-center justify-between gap-3 rounded-[12px] border border-line px-4 py-2.5 sm:flex-col sm:items-start sm:gap-0.5"
                style={{ animationDelay: `${i * 60}ms` }}
              >
                <span className="text-lg font-extrabold tabular-nums">{local}</span>
                <span className="text-right text-xs text-muted sm:text-left">
                  {label ? <span className="mr-1.5 rounded-full bg-accent/20 px-2 py-0.5 font-bold text-ink">{label}</span> : null}
                  {city.tz === BUSINESS_TZ ? "same as clinic" : `${formatTime(instant, BUSINESS_TZ, hour12)} in Dubai`}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="flex items-center gap-1.5 border-t border-line px-5 py-3 text-xs text-muted">
          <Globe size={13} /> Showing times for {city.name} ({city.tz.replace("_", " ")})
        </p>
      </div>
    </div>
  );
}
