"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Smartphone, X } from "lucide-react";
import { FormError } from "@/components/form-error";
import { openInstall, remember, useBrowser } from "@/components/phone/browser";
import { turnOnNotifications } from "./notifications";

/** On a phone, until it's done or closed: put CalBuz on the home screen, then turn on notifications there. */
export function PhoneCard({ user, notifications }: { user: string; notifications: boolean }) {
  const browser = useBrowser();
  const [closed, setClosed] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  if (!browser || !["iphone", "ipad", "android"].includes(browser.platform)) return null;

  const step = !browser.installed
    ? browser.install === "done" ? null : "install"
    // Allowed is only half of it: the device still has to be signed up.
    : notifications && (browser.notifications === "default" || busy || error) ? "notify" : null;
  if (!step || closed === step || remember("localStorage", `calbuz-phone-${step}`)) return null;

  return (
    <section className="card relative mb-6 flex gap-4 p-5 pr-12" data-testid="phone-card" data-step={step}>
      <span className="h-fit rounded-[10px] bg-tint p-2.5 text-brand"><Smartphone size={20} aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <h2 className="font-bold">{step === "install" ? "Put CalBuz on your home screen" : "Know when someone books"}</h2>
        <p className="mt-0.5 mb-3 text-sm text-muted">
          {step === "install" ? "Open it with one tap, and get a notification when a client books." : "Get a notification on this device for new bookings, changes and payments."}
        </p>
        {step === "notify" ? (
          <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => start(async () => setError(await turnOnNotifications(user)))}>
            {busy ? "Turning on…" : "Turn on notifications"}
          </button>
        ) : browser.install === "offered" ? (
          <button type="button" className="btn-primary btn-sm" onClick={openInstall}>Install CalBuz</button>
        ) : (
          <Link href="/app/settings/phone" className="btn-primary btn-sm">Show me how</Link>
        )}
        {error ? <div className="mt-3"><FormError message={error} /></div> : null}
      </div>
      <button
        type="button" aria-label="Close" className="absolute top-2.5 right-2.5 inline-flex size-10 items-center justify-center rounded-full text-muted hover:bg-canvas hover:text-ink"
        onClick={() => { remember("localStorage", `calbuz-phone-${step}`, "closed"); setClosed(step); }}
      >
        <X size={18} aria-hidden />
      </button>
    </section>
  );
}
