# Payments

There are two ways clients pay a business through CalBuz. Neither one sends money through CalBuz.

1. **Direct payments.** These need no setup on the server. The owner adds their own payment links and accounts. The client pays the business and taps "I've paid", and the owner confirms. See below.
2. **Online checkout with Stripe and PayPal.** This needs platform keys on the server (see "Online checkout" below). Until the keys are set, the Stripe and PayPal cards in Integrations say **Coming soon**.

## Direct payments (the business's own links and accounts)

The owner adds ways to pay in **Integrations → Payments → Get paid directly**. A business can add up to 8.

| Kind | What the owner enters | What the client sees |
| --- | --- | --- |
| JazzCash, Easypaisa, SadaPay | A Pakistani mobile number and the name on the account | The number in local style (0300 1234567), the account name and a **Copy** button |
| NayaPay | A NayaPay ID (`name@nayapay`) or a mobile number, and the account name | The same as above |
| Raast | A Raast ID (a mobile number or IBAN) and the account name | The same as above |
| Bank transfer | The bank's name, an IBAN or account number, and the account name | The IBAN in groups of four, the account name and **Copy** |
| PayPal.me | A `paypal.me/name` link | A **Pay** button. The link includes the amount when PayPal takes the business's currency; PayPal doesn't take PKR. |
| Stripe Payment Link | A `https://buy.stripe.com/…` link. It should let customers choose the amount. | A **Pay** button. The link carries `client_reference_id=calbuz-<booking code>` and the client's email. |
| Other link | Button text and an `https://` link, for example Wise | A **Pay** button |

Local wallets are listed first for businesses in Pakistan. Other countries only see the kinds that work everywhere.

**The flow:**

1. A confirmed booking that owes a deposit or price shows **Pay [business] directly** on the client's booking page (`/b/<token>`). The section lists the methods.
2. The client pays in their own app, then fills in **Paid? Let [business] know**: which method, an optional transaction ID and an optional screenshot. Screenshots must be JPEG, PNG or WebP, up to 2 MB. The server checks the file's first bytes. The page shrinks larger images before sending them.
3. The owner gets an email, "Payment to check". **Today** shows a banner, and **Bookings** gets a **Payments to check** tab. The booking card shows the amount, the method, the reference and a **Screenshot** link. The screenshot is served only to that business (`/app/payments/proof/<id>`, `Cache-Control: private, no-store`).
4. The owner checks their account and taps one of two buttons:
   - **Confirm payment** adds the amount to the booking. Paying the deposit makes the booking "deposit paid"; paying the full price makes it "paid".
   - **Not received** shows the client a notice and the form again.

A booking can have one claim waiting at a time, and five claims in all. The activity log records `booking.payment_claimed`, `booking.payment_confirmed` and `booking.payment_rejected`.

If a business has added no methods, the booking page still shows the free-text **How clients pay a deposit** from Settings.

Test: `npm run test:e2e:manual-payments`. Run it against a server started **without** `INTEGRATIONS_MOCK` and without the Stripe and PayPal keys.

# Online checkout: Stripe and PayPal

Owners connect these in **Integrations** (`/app/integrations`). Clients then pay deposits and prices online from their booking page.

| Provider | How the business connects | How the client pays | Where the money goes |
| --- | --- | --- | --- |
| Stripe | **Connect Stripe** creates the business's own Stripe account and opens Stripe's sign-up pages (Stripe Connect, with the full Stripe Dashboard). | Stripe Checkout: card, plus Apple Pay, Google Pay and other methods the business turns on in Stripe. | Straight to the business's Stripe account. |
| PayPal | **Connect PayPal**: the owner logs in with PayPal once, so CalBuz knows which account to pay. No access to the account is kept. | PayPal Checkout. | Straight to the business's PayPal account. |

CalBuz takes no fee and never sees card details.

## How it behaves

- **Which bookings can be paid online.** A confirmed booking with something still due: the service's deposit, or its full price when "pay at the visit" is off. Requests waiting for approval are paid once they're approved.
- **Where the Pay buttons appear.** On the client's booking page, right after booking. The confirmation and reminder emails say "pay online from your booking page", and their button opens it.
- **What happens without online payments.** If the business has connected neither provider, the booking page shows the manual payment instructions from Settings, as before.
- **When a booking counts as paid.** The booking's payment status (deposit paid, or paid) changes only after CalBuz has checked with Stripe or PayPal, either when the client comes back or from the webhook. A payment is counted once, however many times it's reported.
- **Open checkouts.**
  - Each checkout stays open for 31 minutes.
  - Clicking Pay again reuses the open checkout.
  - Switching from Stripe to PayPal closes the open Stripe checkout, so a client can't pay twice.
  - A PayPal payment isn't taken if the booking was paid or cancelled in the meantime.
- **Refunds.** Nothing is refunded automatically, including when a client cancels. Refund from the Stripe Dashboard or the PayPal account, which hold the money.
- **Stripe sign-up left unfinished.** Until Stripe has the details it needs, the card shows **Finish Stripe setup**, and clients aren't offered card payment.
- **Currencies.** PayPal only takes [these currencies](https://developer.paypal.com/docs/reports/reference/paypal-supported-currencies/). For any other currency (PKR, for example), the PayPal card explains it can't be used. Stripe takes most currencies.
- **Activity log.** Records `booking.payment_started`, `booking.payment_received` and `booking.payment_failed`. **Admin → Health** has an "Online payments" row.

## Countries

- **Stripe:** businesses can only have a Stripe account in a [country Stripe supports](https://stripe.com/global). Elsewhere, Connect Stripe says Stripe isn't available in their country. CalBuz's own Stripe account (the platform) must also be in a supported country.
- **PayPal:** receiving money isn't possible in every country. PayPal's rules apply to each business's account.

Pakistan isn't supported by either provider for receiving payments. Businesses there keep the manual payment instructions.

## Stripe setup

1. **Turn on Connect.** In CalBuz's own Stripe account, open **Connect** and click **Get started**.
   - Choose to build a platform.
   - Fill in the platform profile: businesses get the full Stripe Dashboard, Stripe collects their details, and Stripe is responsible for losses.
2. **Set the secret key.** Open **Developers → API keys** and copy the **Secret key** into `STRIPE_SECRET_KEY`.
   - Use `sk_test_…` while testing. In test mode, onboarding accepts test data, and test cards such as `4242 4242 4242 4242` work.
   - Switch to `sk_live_…` for real payments.
3. **Add the webhook.** Open **Developers → Webhooks → Add endpoint**.
   - URL: `https://calbuz.vercel.app/api/payments/stripe/webhook`
   - Choose **Events on Connected accounts**, not "Your account".
   - Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `account.updated`, `account.application.deauthorized`.
   - Copy the endpoint's **Signing secret** (`whsec_…`) into `STRIPE_WEBHOOK_SECRET`.
   - Test mode and live mode have separate endpoints and secrets.
4. **Optional: branding.** Under **Settings → Connect → Branding**, add CalBuz's name, icon and colour. They appear on Stripe's sign-up pages.

Without the webhook, payments still register when the client comes back from Stripe. The webhook covers clients who close the tab first, and Stripe accounts that finish sign-up later.

## PayPal setup

1. **Create the app.** On https://developer.paypal.com, open **Apps & Credentials**. Use the **Sandbox** tab for testing and the **Live** tab for real money. Click **Create App** and choose the **Merchant** type.
2. **Set the credentials.** Copy the app's **Client ID** and **Secret** into `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET`. Set `PAYPAL_ENV=live`, or `sandbox` with sandbox credentials. If it's not set, it defaults to live.
3. **Turn on Log in with PayPal.** In the app's features:
   - Enable **Log in with PayPal**.
   - Return URL: `https://calbuz.vercel.app/api/integrations/paypal/callback`
   - Under **Advanced settings**, tick **Email** and **PayPal account ID (payer ID)**.
   - Add the privacy policy and user agreement URLs: `https://calbuz.vercel.app/privacy` and `https://calbuz.vercel.app/terms`.
   - PayPal may review Log in with PayPal before it works in live mode.
4. **Add the webhook.** In the app's **Webhooks**, click **Add webhook**.
   - URL: `https://calbuz.vercel.app/api/payments/paypal/webhook`
   - Events: **Checkout order approved**, **Payment capture completed**, **Payment capture denied**.
   - Copy the **Webhook ID** into `PAYPAL_WEBHOOK_ID`.

Without the webhook, payments still register when the client comes back from PayPal. The webhook also takes payments from clients who approved but closed the tab.

If PayPal answers an order with `PAYEE_NOT_CONSENTED`, PayPal wants CalBuz onboarded as a PayPal partner before it pays other merchants. That's a separate application to PayPal.

## Server settings

```bash
STRIPE_SECRET_KEY=        # sk_test_… or sk_live_…
STRIPE_WEBHOOK_SECRET=    # whsec_… (Connect webhook endpoint)
PAYPAL_CLIENT_ID=
PAYPAL_CLIENT_SECRET=
PAYPAL_ENV=live           # or sandbox
PAYPAL_WEBHOOK_ID=
```

Redeploy after adding them. Each card in Integrations names the settings it's still missing.

## Testing without real accounts

With `INTEGRATIONS_MOCK=1` (refused on Vercel production), Stripe and PayPal are simulated:

- Connect finishes at once.
- Checkout is a local page with **Pay** and **Cancel**.
- Accounts, checkouts and captures are logged to `INTEGRATIONS_MOCK_FILE`.

Run each command in its own terminal, in this order:

```bash
npm run build
```

```bash
INTEGRATIONS_MOCK=1 INTEGRATIONS_KEY=$(openssl rand -base64 32) INTEGRATIONS_MOCK_FILE=/tmp/integrations.jsonl STRIPE_WEBHOOK_SECRET=whsec_e2e npm start > /tmp/server.log 2>&1
```

```bash
INTEGRATIONS_MOCK_FILE=/tmp/integrations.jsonl STRIPE_WEBHOOK_SECRET=whsec_e2e SERVER_LOG=/tmp/server.log BASE_URL=http://localhost:3000 npm run test:e2e:payments
```
