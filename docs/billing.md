# CalBuz plans: billing with Paddle

Owners buy Pro or Team in **Settings → Plan & billing** (`/app/settings/billing`). Paddle is the reseller and Merchant of Record. It runs the checkout, takes the payment, charges sales tax or VAT, sends receipts and handles refunds. CalBuz follows the subscription and sets the business's plan.

| CalBuz plan | `businesses.plan` | What it changes today |
| --- | --- | --- |
| Free | `free` | Shows the "Booking by CalBuz" badge |
| Pro | `starter` | Removes the badge |
| Team | `business` | Removes the badge |

## How it behaves

- **Buy:** the server creates a Paddle customer (from the owner's email) and a transaction tagged `custom_data.business_id`. Paddle.js then opens the checkout overlay. After payment, Paddle redirects to `/app/settings/billing?checkout=done`. The page looks the subscription up in case the webhook hasn't arrived yet.
- **Switch plan or billing period:** a business with a running subscription switches with no second checkout. The subscription is updated with `prorated_immediately`, so the difference is charged or credited at once.
- **Manage billing:** opens Paddle's customer portal, where the owner can see invoices, change the card and cancel.
- **After a cancellation:** the owner keeps the plan until the paid period ends. The page shows the end date. Changing plan waits until the owner undoes the cancellation.
- **When the plan applies:**
  - `active`, `trialing` or `past_due` (Paddle is retrying the card): the plan is kept.
  - `canceled` or `paused`: the business moves to Free.
- **Webhooks** (`/api/billing/paddle/webhook`):
  - Each is checked against `Paddle-Signature` (HMAC-SHA256 of `ts:body`, 5-minute window).
  - Each event is applied once.
  - An older event can't undo a newer one.
  - A subscription changes a business only if its customer matches.
- **Activity log:** `billing.plan_changed`, `billing.payment_received` and `billing.payment_failed`.

## Paddle setup

Do these steps in the Paddle dashboard: sandbox first, then live. Sandbox and live have separate keys, products and webhooks.

1. **Catalog → Products.**
   - Make a product named **CalBuz Pro** with two prices: monthly ($8, billing every 1 month) and yearly ($80, billing every 1 year).
   - Make **CalBuz Team** the same way: $16 monthly, $160 yearly.
   - CalBuz finds the prices by product name ("Pro" or "Team") and billing period. To pick them exactly, set the `PADDLE_PRICE_*` ids instead.
2. **Developer tools → Authentication.**
   - Create an API key → `PADDLE_API_KEY`. It needs read and write access to customers, transactions, subscriptions and customer portal sessions, plus read access to prices and products.
   - Copy the client-side token → `PADDLE_CLIENT_TOKEN`. It starts with `test_` in sandbox and `live_` in live.
3. **Developer tools → Notifications → New destination.**
   - URL: `https://<your domain>/api/billing/paddle/webhook`
   - Events:
     - `subscription.created`, `subscription.updated`, `subscription.activated`, `subscription.canceled`
     - `subscription.past_due`, `subscription.paused`, `subscription.resumed`, `subscription.trialing`
     - `transaction.completed`, `transaction.payment_failed`
   - Copy the destination's secret key → `PADDLE_WEBHOOK_SECRET`.
4. **Checkout → Checkout settings.** Set the default payment link to `https://<your domain>/app/settings/billing`. It must be on your approved domain.
5. Put the variables in Vercel (Production) and **redeploy**.

| Variable | Value |
| --- | --- |
| `PADDLE_API_KEY` | Server API key (secret) |
| `PADDLE_CLIENT_TOKEN` | Client-side token (`NEXT_PUBLIC_PADDLE_CLIENT_TOKEN` also works) |
| `PADDLE_WEBHOOK_SECRET` | The notification destination's secret key |
| `PADDLE_ENV` | Optional: `sandbox` or `production`. Otherwise it's read from the token. |
| `PADDLE_PRICE_PRO_MONTHLY`, `PADDLE_PRICE_PRO_YEARLY`, `PADDLE_PRICE_TEAM_MONTHLY`, `PADDLE_PRICE_TEAM_YEARLY` | Optional `pri_…` ids |

Until the first three are set, owners see "Paid plans are coming soon". The admin console's **Billing** page names whatever is missing.

**Test a sandbox purchase** with Paddle's test card `4242 4242 4242 4242` (any future date, any CVC). Then check that the plan changes on the billing page and under **Admin → Billing**.

## Testing without Paddle

With `INTEGRATIONS_MOCK=1`, no Paddle calls are made:

- The prices are fixed ($8, $80, $16, $160).
- The checkout and the portal are a local page (`/api/billing/mock-checkout`). Its buttons send signed webhooks to the real webhook route.

Run `npm run test:e2e:billing` (see the script's header for how to start the server).
