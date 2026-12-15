"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

/** Picks which event type (service) the bookings list shows; keeps the tab and search. */
export function EventTypeFilter({ types, current }: { types: { id: string; name: string }[]; current: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  return (
    <select
      aria-label="Event type"
      data-testid="event-type-filter"
      value={current}
      disabled={pending}
      onChange={(e) => {
        const next = new URLSearchParams(params.toString());
        if (e.target.value) next.set("type", e.target.value);
        else next.delete("type");
        const qs = next.toString();
        start(() => router.push(`/app/bookings${qs ? `?${qs}` : ""}`));
      }}
      className="field w-auto rounded-full py-2 pr-9 text-sm"
    >
      <option value="">All event types</option>
      {types.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </select>
  );
}
