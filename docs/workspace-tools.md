# CalBuz workspace tools

## Owner controls

- **Plan & billing** offers one 14-day Pro trial per Free workspace with no linked subscription. Choose the trial on the homepage, pricing, sign-in or signup page to start after authentication or on creation of a new workspace. Ordinary sign-ins leave the plan unchanged. You can also start from billing. It creates no charge or Paddle subscription. At expiry the workspace returns to Free unless subscribed. Existing saved settings are retained.
- **Integrations** allows one shared Google or Outlook calendar on Free. A downgrade keeps the earliest shared connection, even if disconnected at the provider. Disconnect it in CalBuz to switch. Pro allows multiple shared calendars. Team adds staff calendars. Automatic Meet links require a writable Google Calendar for the host. Fixed Meet links also work.
- **Scheduling** imports up to 100 hidden one-on-one drafts per file, with a 500 KB limit. Use CSV headers `name,duration,description` with duration in minutes or a JSON array of event types, optionally under `collection`, `data` or `booking_types`. Name and duration are required. Duplicate names are skipped. Review prices, hours, questions and staff before publishing. No credentials, existing appointments or clients are imported.
- **Service editor** offers weekly visits on Pro for regular services, excluding single-use links and package redemptions. Two to four appointments share a local start time in the host zone. They are reserved together, managed individually and charged separately. Each service can have one percentage code, from 1% to 99%, with no deposit. For packages the discount applies to the total price.
- **Team** rotates online assignments for clients who choose anyone. A host preference takes priority. Invite a signed-in staff member with a one-time code at `/m/staff`. Personal access shows their next seven days and front desk access shows all staff for that period. Both are read-only. Each account can hold one schedule. Reissuing a code revokes the old access. Analytics includes staff performance.
- **Branding & tools** holds page colours, introductory text, booking subdomain verification, WhatsApp reminder controls and developer access. Disconnect credentials or domains here even after a downgrade.

## Operator setup

For a booking domain, the customer adds the TXT challenge shown in Settings under `_calbuz.book.example.com` and verifies the subdomain. Support must confirm the account and domain match, attach that exact host to the production Vercel project, give the customer Vercel's DNS target, then check TLS, the workspace and an appointment link. Remove the Vercel association when the customer disconnects the domain. The original booking URL remains available.

Automatic WhatsApp reminders require a configured Meta sender, an approved template, regular authenticated requests to `/api/cron/messages`, and manually allocated workspace credits. Default template `calbuz_appointment_reminder` takes business name, visit date and time with zone, and a URL button suffix `b/<private token>`. Override with `WHATSAPP_TEMPLATE_REMINDER`. Use the sender and opt-out setup in [clinic queue](clinic-queue.md). Each opted-in confirmed visit gets one reminder, 24 hours before or one hour before for short notice. Visits booked within one hour are skipped. One credit is reserved per attempt and returned after provider rejection. New workspaces start at zero. There is no automatic credit purchase.

## API and webhook contract

Generate a key under Branding & tools. Store the value immediately. Replacing the key invalidates the previous one. Send `Authorization: Bearer <key>` to `GET https://www.calbuz.com/api/v1/bookings`. The response contains `bookings` ordered by booking code and `next`. Pass the numeric value as `?after=<next>` until null. Pages include up to 100 rows and exclude client contact details, answers and private management tokens. Missing, invalid and downgraded keys receive HTTP 401.

One HTTPS Zapier Catch Hook or Make EU/US webhook per workspace receives booking saves, approvals and cancellations. Configure `INTEGRATIONS_KEY` for encrypted storage. Save the signing secret when shown. Validate the hex HMAC-SHA256 signature in `X-CalBuz-Signature` over the exact UTF-8 bytes of `<X-CalBuz-Timestamp>.<raw body>`. The timestamp is Unix milliseconds. Reject stale timestamps and handle repeated events idempotently. The JSON contains `event` (booking followed by a dot and its status) and `booking` with id, code, serviceId, start, end and status. Delivery is best effort with a five-second timeout. Use the read API for reconciliation.

## Local verification

Use a disposable local database and the same environment for a production build and server. Set `INTEGRATIONS_MOCK=1`, a local `INTEGRATIONS_KEY`, `INTEGRATIONS_MOCK_FILE`, `WHATSAPP_MOCK=1` and a test-only `CRON_SECRET`. With the local server URL as `BASE_URL`, run `npm run test:e2e:growth` then `npm run test:e2e:plans` against a seeded demo workspace. Run the separate integration suite last because it clears its mock file.

- **Business logo** is available on every plan under Settings → Business. Choose a JPG, PNG or WebP up to 2 MB, check the preview, then save. The logo appears on the public booking page and in the account menu. Removal restores initials. Free retains the CalBuz badge.
