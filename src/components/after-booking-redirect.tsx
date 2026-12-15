"use client";

import { useEffect, useState } from "react";

/** After a new booking: show the confirmation briefly, then go to the business's own page. */
export function AfterBookingRedirect({ url, business, seconds = 4 }: { url: string; business: string; seconds?: number }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (left <= 0) {
      window.location.assign(url);
      return;
    }
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left, url]);
  return (
    <p role="status" data-testid="redirect-note" className="mt-4 text-center text-sm text-muted">
      Taking you back to {business}
      {left > 0 ? ` in ${left}…` : "…"}{" "}
      <a className="font-semibold text-brand" href={url} data-testid="redirect-now">
        Continue now
      </a>
    </p>
  );
}
