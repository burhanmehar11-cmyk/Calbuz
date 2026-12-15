# Connect a business's own WhatsApp number

Each business can connect its own WhatsApp number from **Integrations →
WhatsApp Business app**. Once it is connected, clinic queue tickets, turn alerts,
follow-ups and appointment reminders are sent from that number instead of
CalBuz's.

This uses Meta's official Embedded Signup. Numbers already on the
WhatsApp Business app are supported ("coexistence"):

1. The owner clicks **Connect WhatsApp** and logs in to Facebook in Meta's popup.
2. They choose to connect their existing WhatsApp Business app.
3. They scan the QR code shown, using the app on their phone (WhatsApp Business
   app 2.24.17 or later).
4. They confirm, and choose whether to share their chat history.

The owner keeps chatting in the app as usual. Meta bills the business's own
WhatsApp account for messages that CalBuz sends, so CalBuz reminder credits
aren't used. Messages the owner sends from the app stay free.

## What CalBuz does after the popup

This is all in `src/server/whatsapp-connect.ts`.

1. Exchanges the 5-minute code for the business token, then seals it with
   `INTEGRATIONS_KEY`.
2. Subscribes the app to the account's webhooks with
   `POST /<WABA_ID>/subscribed_apps`.
3. For app numbers, starts Meta's required contact and history sync within 24
   hours, using `POST /<PHONE_NUMBER_ID>/smb_app_data` (`smb_app_state_sync`,
   then `history`). The phone number is **not** registered. CalBuz
   acknowledges the history webhooks and keeps no chat content.
4. Creates the four Utility templates on the business's account:
   - `calbuz_queue_ticket`
   - `calbuz_turn_alert`
   - `calbuz_follow_up`
   - `calbuz_appointment_reminder`

   The button URLs use `APP_URL`.

A message goes from the business's number only once Meta has **approved** its
template. Until then it goes from CalBuz's number, if one is configured.
Template status updates come from the `message_template_status_update` webhook
or the owner's **Check approval** button.

A STOP reply sent to the business's number opts the person out of that business
only. If the business removes CalBuz in the app (Settings → Account → Business
Platform), Meta sends `account_update` with `PARTNER_REMOVED`. The connection is
then marked as disconnected, and the owner is shown **Reconnect**.

## Meta setup (once, for CalBuz)

1. **Tech Provider.** In the Meta App Dashboard, add the WhatsApp product to
   the CalBuz app, then complete Tech Provider onboarding, including business
   verification.
2. **App Review.** Request advanced access to `whatsapp_business_management`
   and `whatsapp_business_messaging`.
3. **Facebook Login for Business → Settings.** Turn on:
   - Client OAuth login
   - Web OAuth login
   - Enforce HTTPS
   - Embedded Browser OAuth Login
   - Strict mode
   - Login with the JavaScript SDK

   Add `www.calbuz.com` to **Allowed domains** and to **Valid OAuth redirect URIs**.
4. **Facebook Login for Business → Configurations.** Choose **Create from
   template**, then **WhatsApp Embedded Signup Configuration With 60 Expiration
   Token**, and copy the configuration ID.
5. **WhatsApp → Configuration → Webhook.** Set the callback URL to
   `https://www.calbuz.com/api/whatsapp/webhook` and the verify token to
   `WHATSAPP_VERIFY_TOKEN`. Subscribe to these fields:
   - `messages`
   - `account_update`
   - `message_template_status_update`
   - `history`
   - `smb_app_state_sync`
   - `smb_message_echoes`

## Environment variables

| Name | Value |
|---|---|
| `META_APP_ID` | the app ID (top of the App Dashboard) |
| `WHATSAPP_APP_SECRET` | the same app's secret (App settings → Basic); it also verifies webhooks |
| `WHATSAPP_ES_CONFIG_ID` | the configuration ID from step 4 |
| `INTEGRATIONS_KEY` | already set; it seals the business tokens |
| `WHATSAPP_VERIFY_TOKEN` | already set for the webhook |

Until these are set, the card shows "Setup required".

`WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`, CalBuz's own number, are
optional once businesses connect their own numbers.

## Testing

`npm run test:e2e:whatsapp-connect` runs against a server with
`INTEGRATIONS_MOCK=1`. The popup is simulated, Meta "approves" templates on
**Check approval**, and the webhooks are signed with `WHATSAPP_APP_SECRET`. See
the header of `scripts/e2e-whatsapp-connect.cjs`.
