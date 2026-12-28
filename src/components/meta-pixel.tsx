"use client";

import Script from "next/script";
import { useEffect } from "react";

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...a: unknown[]) => void;
  queue?: unknown[];
  loaded?: boolean;
  version?: string;
  push?: unknown;
  disablePushState?: boolean;
};
declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

/** Meta's standard stub: queues calls until fbevents.js loads. */
function fbq(): Fbq {
  if (!window.fbq) {
    const f = function (...args: unknown[]) {
      if (f.callMethod) f.callMethod(...args);
      else f.queue!.push(args);
    } as Fbq;
    f.queue = [];
    f.loaded = true;
    f.version = "2.0";
    f.push = f;
    // Each page sends its own PageView, so the script needn't when the address changes.
    f.disablePushState = true;
    window.fbq = f;
    window._fbq = f;
  }
  return window.fbq;
}

/** The business's own Meta Pixel (Pro): a PageView for each public booking page. See booking-tags.tsx. */
export function MetaPixel({ id }: { id: string }) {
  useEffect(() => {
    const f = fbq();
    // By itself the script sends button clicks, with what's typed in their form, and details of the page.
    f("set", "autoConfig", false, id);
    f("init", id);
    f("track", "PageView");
  }, [id]);
  return <Script id="calbuz-meta-pixel" src="https://connect.facebook.net/en_US/fbevents.js" strategy="afterInteractive" />;
}
