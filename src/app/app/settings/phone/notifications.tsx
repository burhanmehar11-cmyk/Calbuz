"use client";

import { useState, useTransition } from "react";
import { BellOff, BellRing } from "lucide-react";
import { FormStatus } from "@/components/form-status";
import { useBrowser, type Browser } from "@/components/phone/browser";
import { forgetNotifications, turnOnNotifications } from "../../phone/notifications";
import { disconnectDevice, testDevice } from "./actions";

/** How to allow notifications again after saying no. The browser won't ask twice. */
function allowAgain({ platform, installed }: Browser) {
  if (platform === "iphone" || platform === "ipad") return "Open your device’s Settings, tap Notifications, then CalBuz, and turn on Allow Notifications.";
  if (platform === "android" && installed) return "Hold the CalBuz icon, tap App info, then Notifications, and turn them on.";
  return "Click or tap the icon beside the web address, open the site’s permissions, and allow notifications.";
}

/** Notifications on the device looking at this page. `on`: CalBuz has it signed up. */
export function DeviceNotifications({ user, on }: { user: string; on: boolean }) {
  const browser = useBrowser();
  const [busy, start] = useTransition();
  const [state, setState] = useState<{ error?: string; ok?: string }>({});
  if (!browser) return <div className="h-11" aria-hidden />;

  const run = (job: () => Promise<{ error?: string; ok?: string }>) =>
    start(async () => {
      setState({});
      const next = await job().catch(() => ({ error: "That didn’t work. Check your connection and try again." }));
      setState(next);
    });
  const text = (children: React.ReactNode) => <p className="text-muted" data-testid="device-notifications">{children}</p>;

  if (browser.notifications === "unsupported") {
    if (browser.platform === "iphone" || browser.platform === "ipad")
      return text("On iPhone and iPad, notifications come from the app. Add CalBuz to your home screen first, open it from its icon, and turn them on there.");
    return text("This browser can’t show notifications. Open CalBuz in Chrome, Edge, Firefox or Safari.");
  }
  if (browser.notifications === "denied")
    return (
      <div data-testid="device-notifications">
        <p className="flex items-center gap-2 font-semibold"><BellOff size={18} className="text-muted" aria-hidden /> This device blocks notifications from CalBuz.</p>
        <p className="mt-1 text-muted">{allowAgain(browser)} Then come back here.</p>
      </div>
    );
  return (
    <div className="space-y-4" data-testid="device-notifications">
      {on && browser.notifications === "granted" ? (
        <>
          <p className="flex items-center gap-2 font-semibold"><BellRing size={18} className="text-success" aria-hidden /> On for this device</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button" className="btn-secondary btn-sm" disabled={busy}
              onClick={() => run(async () => { const { error } = await testDevice(); return error ? { error } : { ok: "Sent. It arrives in a few seconds." }; })}
            >
              Send a test
            </button>
            <button
              type="button" className="btn-ghost btn-sm" disabled={busy}
              onClick={() => run(async () => { await disconnectDevice(); await forgetNotifications(); return {}; })}
            >
              Turn off
            </button>
          </div>
        </>
      ) : (
        <button
          type="button" className="btn-primary w-full sm:w-auto" disabled={busy}
          onClick={() => run(async () => { const error = await turnOnNotifications(user); return error ? { error } : {}; })}
        >
          <BellRing size={17} aria-hidden /> {busy ? "Turning on…" : "Turn on notifications"}
        </button>
      )}
      <FormStatus state={state} />
    </div>
  );
}
