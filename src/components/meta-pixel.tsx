"use client";

import Script from "next/script";
import { useEffect } from "react";
import type { Conversion } from "./google-tag";

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown };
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
    window.fbq = f;
    window._fbq = f;
  }
  return window.fbq;
}

/**
 * The business's own Meta Pixel on its public booking pages (Pro): a PageView on
 * each page and, with `conversion`, one Schedule and one Lead event per booking.
 * Only the value, currency and service name are sent: never the client's details.
 */
export function MetaPixel({ id, conversion }: { id: string; conversion?: Conversion | null }) {
  useEffect(() => {
    const f = fbq();
    f("init", id);
    f("track", "PageView");
    if (!conversion) return;
    const key = `calbuz-pixel-${conversion.id}`;
    try {
      if (sessionStorage.getItem(key)) return; // a reload doesn't count twice
      sessionStorage.setItem(key, "1");
    } catch {}
    const params = { value: conversion.value, currency: conversion.currency, content_name: conversion.service };
    f("track", "Schedule", params, { eventID: `schedule-${conversion.id}` });
    f("track", "Lead", params, { eventID: `lead-${conversion.id}` });
  }, [id, conversion]);
  return <Script id="calbuz-meta-pixel" src="https://connect.facebook.net/en_US/fbevents.js" strategy="afterInteractive" />;
}
