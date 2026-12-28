import { useSyncExternalStore } from "react";
import { platformOf, type Platform } from "@/lib/device";

/** What this browser can do for the phone app: install it, and show notifications. See docs/phone-app.md. */
export type Browser = {
  platform: Platform;
  /** CalBuz was opened from its own icon, not in a browser tab. */
  installed: boolean;
  /** Whether the browser has its own install window for us to open, just used it, or needs the steps. */
  install: "offered" | "done" | "by hand";
  notifications: "unsupported" | NotificationPermission;
};

type InstallOffer = Event & { prompt(): Promise<{ outcome: "accepted" | "dismissed" }> };

let offer: InstallOffer | null = null;
let added = false;
let current: Browser | null = null;
const watchers = new Set<() => void>();

export function readBrowser(): Browser {
  return {
    platform: platformOf(navigator.userAgent, navigator.maxTouchPoints),
    installed: matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true,
    install: added ? "done" : offer ? "offered" : "by hand",
    notifications: "serviceWorker" in navigator && "PushManager" in window && "Notification" in window ? Notification.permission : "unsupported",
  };
}

/** Tells the page when anything above changed. */
export function lookAgain() {
  const next = readBrowser();
  if (current && (Object.keys(next) as (keyof Browser)[]).every((k) => next[k] === current![k])) return;
  current = next;
  watchers.forEach((w) => w());
}

if (typeof window !== "undefined") {
  // Fired once, soon after a page loads (Chrome, Edge, Samsung Internet): kept for our own button.
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    offer = e as InstallOffer;
    lookAgain();
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    added = true;
    lookAgain();
  });
}

function watch(changed: () => void) {
  watchers.add(changed);
  // Back from the phone's settings, where notifications may have been allowed or blocked.
  document.addEventListener("visibilitychange", lookAgain);
  return () => {
    watchers.delete(changed);
    document.removeEventListener("visibilitychange", lookAgain);
  };
}

/** Null on the server and for the first moment in the browser. */
export const useBrowser = () => useSyncExternalStore(watch, () => (current ??= readBrowser()), () => null);

/** Opens the browser's own install window. */
export async function openInstall(): Promise<void> {
  const asked = offer;
  // An offer works once. The browser makes another when it is turned down.
  offer = null;
  await asked?.prompt();
  lookAgain();
}

/** Reads, saves or (null) removes something this browser keeps. Storage can be switched off, and then it throws. */
export function remember(where: "localStorage" | "sessionStorage", key: string, value?: string | null): string | null {
  try {
    if (value === null) window[where].removeItem(key);
    else if (value !== undefined) window[where].setItem(key, value);
    return window[where].getItem(key);
  } catch {
    return null;
  }
}
