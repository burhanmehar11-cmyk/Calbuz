"use client";

import Script from "next/script";
import { useEffect } from "react";
import { googleTag } from "@/lib/after-booking";

type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

function gtag(): Gtag {
  window.dataLayer = window.dataLayer ?? [];
  if (!window.gtag) {
    window.gtag = function () {
      // gtag.js reads the arguments object itself.
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments);
    };
    window.gtag("js", new Date());
  }
  return window.gtag;
}

/** The business's own Google tag (Pro): a page view for each public booking page. See booking-tags.tsx. */
export function GoogleTag({ id }: { id: string }) {
  const { tag } = googleTag(id);
  useEffect(() => {
    gtag()("config", tag);
  }, [tag]);
  return <Script id="calbuz-gtag" src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tag)}`} strategy="afterInteractive" />;
}
