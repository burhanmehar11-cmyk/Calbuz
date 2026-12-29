"use client";

import { useT } from "@/components/lang";
import { useEffect, useState } from "react";

/** After a new booking: show the confirmation briefly, then go to the business's own page. */
export function AfterBookingRedirect({ url, business, seconds = 4 }: { url: string; business: string; seconds?: number }) {
  const t = useT();
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (left <= 0) {
      window.location.assign(url);
      return;
    }
    const timer = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [left, url]);
  return (
    <p role="status" data-testid="redirect-note" className="mt-4 text-center text-sm text-muted">
      {left > 0 ? t.n(left, "Taking you back to {business} in {n}…", "Taking you back to {business} in {n}…", { business }) : t("Taking you back to {business}…", { business })}
      {" "}
      <a className="font-semibold text-brand" href={url} data-testid="redirect-now">
        {t("Continue now")}
      </a>
    </p>
  );
}
