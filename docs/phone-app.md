# Phone app

CalBuz installs on iPhone, iPad, Android and computers straight from the browser (a web app). It opens the dashboard from its own icon, full screen, and can notify the owner when a client books. It is on every plan and isn't in the App Store or Google Play.

| Part | Where |
| --- | --- |
| Name, icons, shortcuts, install pictures | `src/app/manifest.ts`, `public/brand/phone/` |
| Install steps for the device in use, or a QR code on a computer | `src/components/phone/install.tsx`, on `/features/phone-app` and Settings → Phone app |
| Card on the Today page, on phones only | `src/app/app/phone/phone-card.tsx` |
| Service worker: shows notifications and the offline page | `public/sw.js`, `public/offline.html` |
| Sending notifications | `src/server/push.ts` |

Pages that clients open don't link the manifest. With it, a booking page saved to a home screen would open the owner's dashboard.

## Setup

Nothing beyond `INTEGRATIONS_KEY`, which already seals calendar tokens. The first visit to Settings → Phone app makes the key pair that browsers know CalBuz by, and stores it sealed in `platform_secrets`. If `INTEGRATIONS_KEY` changes, a new pair is made and each device signs up again the next time the app is opened there. Until then its notifications fail.

`/admin/health` shows the number of devices and the last failure.

## Notifications

`notify()` in `src/server/notifications.ts` fills the bell and passes the same thing to `pushNotice()`. Bookings, requests, changes, cancellations, payments, poll votes and support replies go to the phone. News from CalBuz and trial reminders never do.

- One row in `push_subscriptions` per device, tied to its session. Logging out, or being logged out from the device list, ends its notifications.
- The message is encrypted for that one device. Apple, Google, Mozilla or Microsoft deliver it but can't read it.
- The server only calls the addresses in `src/lib/push-endpoint.ts`. A browser with another notification service is refused, and the address's host is in the server log.
- An address that answers 404 or 410 is deleted. Other failures are retried once and shown in System health.
- An owner with several brands gets the brand's name in the message. Tapping it goes through `/app/open`, which switches to that brand first.
- Links use the public site address (`SITE_URL`), not `APP_URL`. The app is installed from `www.calbuz.com`, and another address would open outside it.

The message has the shape of [Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/), which recent Safari versions show without the service worker. Other browsers hand it to `public/sw.js`.

## Good to know

- **iPhone and iPad:** notifications work only from the app on the home screen (iOS 16.4 or later). It has its own login, separate from Safari's. After "Don't Allow", iOS doesn't ask again. The page then explains where to turn them on.
- **A lost phone:** the device list only shows devices with notifications on. For any other, "Log out everywhere else" in Settings → Phone app ends every login of that owner except the one in use.
- **The app's identity is `/app`** (`id` in the manifest). Changing it would make existing installs a different app.
- **Nothing about clients is stored on the device.** Without a connection the app shows `offline.html`, not old bookings.

## Tests

`npm run test:e2e:phone` runs against a server started with `INTEGRATIONS_MOCK=1`, `INTEGRATIONS_KEY` and `INTEGRATIONS_MOCK_FILE`. Messages go to that file instead of the notification services, and the test decrypts them. Installing on a real phone and real delivery have to be tried by hand.
