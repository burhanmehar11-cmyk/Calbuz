# CalBuz

**Get booked. Skip the back-and-forth.** Online booking for salons, clinics, tutors, coaches and consultants, anywhere in the world.

CalBuz covers the scheduling features people expect from tools like Calendly and TidyCal. It adds what local service businesses ask for: WhatsApp click-to-chat (no per-message cost) next to email, deposits in any currency, no-show tracking, a front-desk mode, and each country's public holidays. The feature-by-feature comparison and roadmap are in [`docs/competitor-analysis.md`](docs/competitor-analysis.md).

## What works today

**Worldwide**
- The country is chosen at sign-up (guessed from the browser or hosting headers). It sets:
  - currency (ISO minor units, so ¥ and KWD work), time zone and message language
  - whether clients are asked for WhatsApp or email first
  - the Friday prayer break, on by default only where it's usual
  - public holidays (date-holidays, 200+ countries; moon-sighting dates are marked *Expected* until the owner confirms them)
- Phone numbers are read in the business's local format (`0300 1234567`, `07400 123456`, `(201) 555-0123`) or with `+` and a country code. They are stored as E.164.
- Clients see times in their own time zone, with a picker and an am/pm / 24h switch. Their zone is saved on the booking and used on their confirmation and emails.
- Everything is editable later in Settings → Business → Region.

**Client booking (mobile first)**
- Business page at `/<slug>`; booking flow at `/<slug>/<service>`:
  - choose staff or "Anyone available"
  - pick a date and time
  - give your name, then WhatsApp and/or email depending on the business
  - answer the service's own questions
- Confirmation and manage page at `/b/<token>`: WhatsApp message link, Add to calendar (.ics), directions, deposit instructions, cancel.
- Single-use links at `/s/<token>` work for exactly one booking, also for hidden services.
- Slots are re-checked inside a per-business advisory lock, so two clients can't book the same time.

**Email**
- Booking confirmation to the client, with an .ics attachment, and a new-booking notice to the owner.
- Reminder emails for bookings in the next 24 hours, sent by `GET /api/cron/reminders` (Bearer `CRON_SECRET`). Run it every 10–15 minutes.
- The same job retries confirmations that didn't go out.
- Without `SMTP_URL`, emails print to the server log.

**Owner app (`/app`)**
- **Today:** agenda, check-in (Arrived / Late / No-show), payments received, still-to-collect total.
- **Add booking:** walk-in or phone booking, with a phone number or email.
- **Bookings:** upcoming, to approve, past and cancelled. Answers to booking questions show on each booking.
- **Reminders:** tomorrow's WhatsApp queue (tap Send, then mark Confirmed). Email-only clients get the automatic email instead.
- **Services:**
  - 1:1 and group services with length, price, deposit, buffers, daily cap and approval
  - which staff do it, plus a colour
  - **custom questions**: short answer, paragraph, or choose-one
  - **one-time links**, created from the service card
- **Clients:** search, no-show filter, WhatsApp rebook nudge or email.
- **Settings:**
  - Business: profile, region, contact mode, language (English, Español, Français, العربية, اردو, Roman Urdu), payment instructions, booking rules
  - Hours & holidays
  - Team
  - Messages (editable templates)
  - **Share & embed**: link, website iframe, Book now button, email-signature link

**Look:** navy and bright blue on white with an amber accent. All colour tokens are in `src/app/globals.css`. Font: Plus Jakarta Sans.

## Not built yet

See the full matrix in `docs/competitor-analysis.md`. Main gaps:

| Area | Needs |
| --- | --- |
| Stripe / PayPal checkout, coupons, cancellation fees | Stripe and PayPal accounts |
| Google / Outlook / Apple calendar sync; Zoom / Meet / Teams links | OAuth app credentials |
| SMS reminders | An SMS provider |
| Packages, recurring bookings, subscriptions | To do |
| Collective and round-robin team events, routing forms, polls | To do |
| Calendar view, CSV export, owner reschedule, waitlist, reviews | To do |
| API, webhooks, Zapier, Calendly import | To do |

## Run it locally

Needs Node 20+ and Postgres 14+.

```bash
cp .env.example .env
```

```bash
npm install
```

```bash
npm run db:migrate
```

```bash
npm run db:seed
```

```bash
npm run dev
```

- Booking page: http://localhost:3000/glow-salon
- Owner app: http://localhost:3000/app (log in as `demo@calbuz.com` / `calbuz123`)

Environment (see `.env.example`):
- `DATABASE_URL` and `APP_URL`
- optional `SMTP_URL` and `MAIL_FROM` for email
- `CRON_SECRET` for the reminders job

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js |
| `npm test` | Unit tests: slot engine, phone, money, time, countries, WhatsApp, .ics, holidays |
| `npm run typecheck` / `lint` | TypeScript and ESLint |
| `npm run db:generate` | New migration from `src/db/schema.ts` |
| `npm run db:migrate` / `db:seed` | Apply migrations and seed demo data |
| `npm run test:e2e` | Browser test against a running, seeded server (needs Playwright with Chromium) |

## Code map

```
src/
  app/
    page.tsx                 landing page
    (auth)/                  signup, login, server actions
    onboarding/              create business (country, time zone, number)
    [slug]/                  public business page
    [slug]/[service]/        booking page, booking flow, server action
    s/[token]/               single-use booking links
    b/[token]/               confirmation / manage page, invite.ics
    api/availability/        open slots as JSON
    api/cron/reminders/      email reminders and confirmation retries
    app/                     owner app
  db/schema.ts               Drizzle schema (Postgres)
  lib/                       pure, tested logic
    availability.ts          slot engine
    countries.ts             country defaults, time zones, currencies
    phone.ts money.ts time.ts ics.ts holidays.ts whatsapp.ts
  server/                    auth, bookings, availability, email, owner queries
docs/competitor-analysis.md  Calendly and TidyCal study, feature matrix, roadmap
scripts/seed.ts, scripts/e2e.cjs
```

### Notes on the stack

- **Next.js 16 with Cache Components.** Pages render a static shell and stream per-request data inside `<Suspense>`. Read the bundled docs in `node_modules/next/dist/docs/` (see `AGENTS.md`). Any clock read after `cookies()` needs `await io()` first.
- **Drizzle ORM + postgres.js.** Raw `sql` fragments need ISO strings for timestamps, not `Date` objects.
- **Times:** instants are stored in UTC. Scheduling maths runs in the business time zone; display follows the viewer's.
- **WhatsApp:** click-to-chat links only (`wa.me/<number>?text=…`), so there is no API, no approval and no per-message cost. "Opened" is the honest status.
- **Email:** `after()` sends right after the response, best-effort. The cron route is the durable path.
