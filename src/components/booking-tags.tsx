"use client";

import { useEffect, useState } from "react";
import { keepFields } from "@/components/keep-fields";
import { SCRIPTED, withoutDetails, type Conversion } from "@/lib/after-booking";

/*
 * Tags on the pages a business's clients open: its own Google tag and Meta Pixel (Pro), or CalBuz's Clarity (Free).
 *
 * These scripts read the page's address and text by themselves, for as long as the document is open, wherever the
 * app goes in it. A client's private link (a booking, a one-time link, a poll, a member's page) lets anyone who has
 * it act for that client. So:
 * - tags run only on pages anyone may open: `tags` on Brand;
 * - going from one of those to a private page, or back, loads a new document: openPage below, or a plain <a>;
 * - a private page tells the next one only which site it was: Referrer-Policy in next.config.ts;
 * - a name or email in a link is out of the address before the tags start: CleanAddress.
 * scripts/e2e-private-links.cjs checks all of this.
 */

/** Starts the tags inside it once the address holds no name or email. */
export function CleanAddress({ children }: { children: React.ReactNode }) {
  const [clean, setClean] = useState(false);
  useEffect(() => {
    // After the router has started, so that it learns the new address and doesn't put the old one back.
    const t = setTimeout(() => {
      const address = withoutDetails(window.location.href);
      if (address) window.history.replaceState(null, "", address);
      setClean(true);
    });
    return () => clearTimeout(t);
  }, []);
  return clean ? children : null;
}

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * Tells the tags on this page about the booking just made: generate_lead for Google (and the Ads conversion, if
 * set), Schedule and Lead for Meta. Done when they've had time to send it, or after a second if they're blocked.
 */
export async function trackBooking({ id, value, currency, service, sendTo }: Conversion): Promise<void> {
  const { gtag, fbq } = window;
  const sent: Promise<void>[] = [];
  if (gtag) {
    const params = { value, currency, transaction_id: id, items: [{ item_name: service }] };
    const send = (name: string, more?: object) =>
      sent.push(new Promise((done) => gtag("event", name, { ...params, ...more, event_callback: () => done() })));
    send("generate_lead");
    if (sendTo) send("conversion", { send_to: sendTo });
  }
  if (fbq) {
    const params = { value, currency, content_name: service };
    fbq("track", "Schedule", params, { eventID: `schedule-${id}` });
    fbq("track", "Lead", params, { eventID: `lead-${id}` });
    sent.push(wait(500)); // It doesn't say when it's done.
  }
  await Promise.race([Promise.all(sent), wait(1000)]);
}

/** onSubmit for a form whose action answers with the page to open next. Give the form the action itself too. */
export const thenOpenPage = (action: (fd: FormData) => void) =>
  keepFields((fd) => {
    fd.set(SCRIPTED, "1");
    action(fd);
  });

/** Opens a page as a new document, which leaves this page's tags behind. */
export function openPage(address: string) {
  // The browser may bring this page back just as it was, its form still busy. Start it afresh then.
  window.addEventListener("pageshow", (e) => { if (e.persisted) window.location.reload(); });
  window.location.assign(address);
}
