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

export type Conversion = { id: string; value: number; currency: string; service: string };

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

/**
 * The business's own Google tag on its public booking pages (Pro). Sends a page view,
 * and with `conversion`, one generate_lead event per booking (and the Ads conversion if a label is set).
 */
export function GoogleTag({ id, conversion }: { id: string; conversion?: Conversion | null }) {
  const { tag, sendTo } = googleTag(id);
  useEffect(() => {
    const g = gtag();
    g("config", tag);
    if (!conversion) return;
    const key = `calbuz-conversion-${conversion.id}`;
    try {
      if (sessionStorage.getItem(key)) return; // a reload doesn't count twice
      sessionStorage.setItem(key, "1");
    } catch {}
    const params = { value: conversion.value, currency: conversion.currency, transaction_id: conversion.id, items: [{ item_name: conversion.service }] };
    g("event", "generate_lead", params);
    if (sendTo) g("event", "conversion", { ...params, send_to: sendTo });
  }, [tag, sendTo, conversion]);
  return <Script id="calbuz-gtag" src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tag)}`} strategy="afterInteractive" />;
}
