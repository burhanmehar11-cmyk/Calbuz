import { lookAgain, readBrowser, remember } from "@/components/phone/browser";
import { connectDevice } from "../settings/phone/actions";

/** Whose notifications this browser shows. Kept when they log out, so they come back when that person does. */
const OWNER = "calbuz-notifications";
/** The visit this browser last signed up in, to do it once per visit and not on every page. */
const VISIT = "calbuz-notifications-visit";

/** public/sw.js. Always checked against the server's copy, never a cached one. */
const worker = () => navigator.serviceWorker.register("/sw.js", { scope: "/app", updateViaCache: "none" });

const toKey = (buffer: ArrayBuffer | null | undefined) =>
  buffer ? btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "";
const fromKey = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

const details = (s: PushSubscription) => ({
  endpoint: s.endpoint,
  p256dh: toKey(s.getKey("p256dh")),
  auth: toKey(s.getKey("auth")),
  key: toKey(s.options.applicationServerKey),
  touch: navigator.maxTouchPoints,
});

/** Signs this device up, again if CalBuz's key or the browser's address changed. `first`: they just turned them on. */
async function signUp(first: boolean): Promise<string | null> {
  const registration = await worker();
  let mine = await registration.pushManager.getSubscription();
  let answer = await connectDevice(mine && details(mine), first);
  if ("signUp" in answer) {
    await mine?.unsubscribe();
    // The worker has to be running before the browser takes a sign-up.
    await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error("no worker")), 10_000))]);
    mine = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromKey(answer.signUp) });
    answer = await connectDevice(details(mine), first);
  }
  return "error" in answer ? answer.error : "signUp" in answer ? "That didn’t work. Please try again." : null;
}

/** Asks for permission, which has to happen right on the tap, then signs up. Returns what went wrong, if anything. */
export async function turnOnNotifications(user: string): Promise<string | null> {
  const permission = await Notification.requestPermission();
  lookAgain();
  if (permission === "denied") return null; // The page now says how to allow them again.
  if (permission !== "granted") return "Choose Allow when your browser asks, and you’re done.";
  try {
    const error = await signUp(true);
    if (error) return error;
  } catch (err) {
    console.error("[notifications]", err);
    return "Your browser couldn’t turn on notifications. Check your connection and try again.";
  }
  remember("localStorage", OWNER, user);
  return null;
}

export async function forgetNotifications() {
  remember("localStorage", OWNER, null);
  try {
    const registration = await navigator.serviceWorker.getRegistration("/app");
    await (await registration?.pushManager.getSubscription())?.unsubscribe();
  } catch {
    // CalBuz has stopped sending either way.
  }
}

/** Once per visit: keeps the installed app's worker fresh, and notifications going to the right address. */
export async function keepUp(user: string, visit: string) {
  if (!("serviceWorker" in navigator)) return;
  const { installed, notifications } = readBrowser();
  const wanted = remember("localStorage", OWNER) === user && notifications === "granted";
  if ((!installed && !wanted) || remember("sessionStorage", VISIT) === visit) return;
  try {
    if (wanted) await signUp(false);
    else await worker();
    remember("sessionStorage", VISIT, visit);
  } catch (err) {
    console.error("[notifications]", err);
  }
}

/** The number on the app's icon, on phones and computers that show one. */
export function setBadge(unread: number) {
  const done = unread ? navigator.setAppBadge?.(unread) : navigator.clearAppBadge?.();
  done?.catch(() => {});
}
