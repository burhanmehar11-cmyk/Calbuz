# Clinic queue and WhatsApp messages

An optional live queue for one-to-one appointments. Turn it on in
**Settings → Clinic queue**.

## How it works

- **Tickets.** A confirmed 1:1 booking gets a ticket per doctor per clinic day
  (`#1`, `#2`, …), issued in the same transaction that confirms it. This covers
  online bookings, walk-ins and phone bookings, and requests once they are
  approved. A request awaiting approval has no ticket and is not in the line.
- **Line order.** Booked time, then ticket number. Walk-ins are booked at
  their arrival time, so they slot in among online bookings.
- **Estimate.** For a waiting patient:
  `max(booked time, now + time left in the current visit + visits of everyone waiting ahead) + the doctor's delay`.
  The patient being seen counts among the people ahead.
- **Patient page** (`/b/<token>`, the existing booking link). It shows Now
  serving, Your ticket, People ahead and Estimated wait. The countdown ticks
  every second from the server clock, and the page polls
  `/api/queue/<token>` every 3 seconds and whenever the phone returns to the
  page. It shows "You're next" when nobody is ahead and "It's your turn" when
  the desk calls the ticket. Patients see ticket numbers only.
- **Desk** (`/app/queue`). Today's line per doctor, with these actions:
  Call next / Call, Finish visit, No-show (and Back in line), +10 min, and
  Clear. The page refreshes itself every 4 seconds.

## Email confirmation

Every booking with an email address also gets a confirmation email with the
calendar file: online bookings, walk-ins and phone bookings, and requests once
they are approved (the request email comes first). For a clinic queue booking
the email shows the ticket number and links the live queue. It is sent when
`SMTP_URL` is set; without it the email is printed to the server log.

## WhatsApp messages

Patients opt in with an unchecked box when booking. For walk-ins, the desk
ticks it after the patient agrees. A patient can turn messages off or on from
their booking page, or reply STOP or START on WhatsApp.

| Message | When | Template |
|---|---|---|
| Ticket | When the booking is confirmed | `calbuz_queue_ticket` |
| Turn alert | Once, when the live estimate first reaches about 15 minutes (also after a queue jump). The estimate is rechecked just before sending, and the alert moves later if the doctor runs late. | `calbuz_turn_alert` |
| Follow-up | N days after the visit is marked completed (per service: off, 3, 7, 14, 30 or custom; default 7), at the same clinic-local time, kept between 09:00 and 20:00 | `calbuz_follow_up` |

Jobs live in `message_jobs`, with one row per (kind, booking). Before each
send, the job is claimed and these are rechecked:

- consent and opt-outs
- booking status (cancelled, no-show, not completed)
- whether the queue is still on
- for follow-ups, whether the patient has already booked again

A send whose outcome is unknown, for example because the server died
mid-call, is marked failed and is never retried. That prevents duplicates.
Retryable errors (rate limits, 5xx) back off and are tried up to 5 times.

Activity events hold counts, ticket numbers and reason codes only. Patient
names, numbers and message text are never logged. The admin page
`/admin/queue` shows queue activity, completed visits, pending messages and
send failures.

## Settings for real sends

Each clinic can instead connect its own WhatsApp Business app number by QR code: see [whatsapp-connect.md](whatsapp-connect.md).

### 1. WhatsApp Business Platform (Meta)

1. In Meta Business Manager, create (or use) a WhatsApp Business Account and
   add the clinic's sending number. Note its **Phone number ID**.
2. Create a **System user**, give it the WhatsApp app, and generate a
   **permanent token** with `whatsapp_business_messaging` and
   `whatsapp_business_management`.
3. From the app's settings, copy the **App secret**.
4. Create these three templates (language **English**, `en`) and wait until
   each one is **Approved**:

**`calbuz_queue_ticket`**, category Utility
- Body: `Hello from {{1}}. Your visit: {{2}}. Your queue ticket is #{{3}}. Watch the live queue to see when it's your turn.`
- Sample values: `Shifa Clinic` / `Fri 11 Dec, 10:40 AM with Dr Amina` / `14`
- Footer: `Reply STOP to opt out`
- Button: Visit website, dynamic URL `https://<your-domain>/{{1}}`, text `Live queue`, sample `b/abc123`

**`calbuz_turn_alert`**, category Utility
- Body: `Update from {{1}}: Your turn is coming up in about {{2}} minutes. Check your live queue before you leave.`
- Sample values: `Shifa Clinic` / `15`
- Footer: `Reply STOP to opt out`
- Button: Visit website, dynamic URL `https://<your-domain>/{{1}}`, text `Live queue`

**`calbuz_follow_up`**, category Utility (Meta may class it as Marketing)
- Body: `Hello from {{1}}. Would you like to book a follow-up with us? Choose a time that works for you.`
- Sample value: `Shifa Clinic`
- Footer: `Reply STOP to opt out`
- Button: Visit website, dynamic URL `https://<your-domain>/{{1}}`, text `Book follow-up`, sample `shifa-clinic/consultation?ref=follow_up`

Meta doesn't accept a body that starts or ends with a variable, which is why each one opens with a short greeting.
`<your-domain>` must be the same host as `APP_URL`. If you name the
templates differently or use another language, set the
`WHATSAPP_TEMPLATE_*` and `WHATSAPP_TEMPLATE_LANGUAGE` variables.

5. In the app's WhatsApp settings, set up the **webhook**:
   - Callback URL: `https://<your-domain>/api/whatsapp/webhook`
   - Verify token: the value of `WHATSAPP_VERIFY_TOKEN`
   - Subscribe to the **messages** field. This brings in STOP/START replies
     and delivery statuses.

### 2. Vercel environment variables (Production)

| Name | Value |
|---|---|
| `WHATSAPP_TOKEN` | the system-user token |
| `WHATSAPP_PHONE_NUMBER_ID` | the phone number ID |
| `WHATSAPP_APP_SECRET` | the app secret |
| `WHATSAPP_VERIFY_TOKEN` | a long random string (the same one you type into Meta) |
| `CRON_SECRET` | a long random string |
| `APP_URL` | `https://calbuz.vercel.app` (or your domain) |

Optional: `WHATSAPP_API_VERSION` (default `v23.0`),
`WHATSAPP_TEMPLATE_LANGUAGE` (default `en`), and `WHATSAPP_TEMPLATE_TICKET`,
`WHATSAPP_TEMPLATE_TURN` and `WHATSAPP_TEMPLATE_FOLLOW_UP`.
Do **not** set `WHATSAPP_MOCK` or `CALBUZ_TEST_CLOCK` in production. Both are
refused or ignored there anyway. Redeploy after changing variables.

### 3. Scheduler: every minute

Vercel's Hobby plan runs cron jobs only once a day, so use an external
scheduler, for example cron-job.org (free):

- URL: `https://<your-domain>/api/cron/messages`
- Method: GET, every 1 minute
- Header: `Authorization: Bearer <CRON_SECRET>`

Each run leaves a heartbeat. The desk and `/admin/health` show "Setup
required" for the scheduler until a run has been seen in the last 10 minutes.
While the desk page or a patient's live queue is open, due turn alerts also
go out between runs. Follow-ups rely on the scheduler alone.

## Testing

- `npm test`: estimate, turn-alert timing and follow-up timing, including
  daylight-saving changes.
- `npm run test:e2e:queue`: the full acceptance run in two browsers, with
  the mock sender and test clock. See the header of `scripts/e2e-queue.cjs`
  for the server command.
