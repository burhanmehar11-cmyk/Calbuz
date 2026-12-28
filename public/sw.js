/*
 * CalBuz's service worker, for owners who installed the app or turned on notifications. It shows
 * notifications, and a page of our own when the dashboard is opened without a connection.
 * It keeps no bookings or client details on the device. See docs/phone-app.md.
 */
const CACHE = "calbuz-offline-1";
const OFFLINE = "/offline.html";
const HOME = "/app";

const isDashboard = (path) => path === HOME || path.startsWith(HOME + "/");

/** A notification's page, at the address this device uses CalBuz at. */
function onThisSite(address) {
  try {
    const { pathname, search } = new URL(address);
    return self.location.origin + pathname + search;
  } catch {
    return self.location.origin + HOME;
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(OFFLINE, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
      // Pages load as fast as without a service worker: the request starts while this one wakes up.
      await self.registration.navigationPreload?.enable();
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  // Page loads of the dashboard only. The scope also covers booking pages whose name starts with "app".
  if (event.request.mode !== "navigate" || !isDashboard(new URL(event.request.url).pathname)) return;
  event.respondWith(
    (async () => {
      try {
        return (await event.preloadResponse) || (await fetch(event.request));
      } catch {
        return (await caches.match(OFFLINE)) || Response.error();
      }
    })(),
  );
});

self.addEventListener("push", (event) => {
  // The shape is src/server/push.ts's. Every push must show something, or the phone stops allowing them.
  let notice = {};
  try {
    notice = event.data?.json()?.notification ?? {};
  } catch {
    // Not ours: show the plain one.
  }
  const unread = Number(notice.app_badge);
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(notice.title || "CalBuz", {
        body: notice.body || "",
        tag: notice.tag,
        icon: "/brand/app-icon-192.png",
        badge: "/brand/phone/badge.png",
        data: { url: onThisSite(notice.navigate) },
      }),
      // The number on the app's icon, where the phone or computer shows one.
      unread > 0 ? self.navigator.setAppBadge?.(unread)?.catch(() => {}) : undefined,
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { url } = event.notification.data;
  event.waitUntil(
    (async () => {
      // Only a window already on that page is reused: another one may hold something half typed.
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const there = windows.find((w) => w.url === url);
      return there ? there.focus() : self.clients.openWindow(url);
    })(),
  );
});
