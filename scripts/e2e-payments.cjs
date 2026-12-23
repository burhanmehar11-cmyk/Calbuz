/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for online payments (Stripe Checkout and PayPal Checkout)
 * with the providers mocked, against a running server on a LOCAL database:
 *
 *   npm run build
 *   INTEGRATIONS_MOCK=1 INTEGRATIONS_KEY=$(openssl rand -base64 32) INTEGRATIONS_MOCK_FILE=/tmp/integrations.jsonl \
 *   STRIPE_WEBHOOK_SECRET=whsec_e2e npm start > /tmp/server.log 2>&1
 *   INTEGRATIONS_MOCK_FILE=/tmp/integrations.jsonl STRIPE_WEBHOOK_SECRET=whsec_e2e SERVER_LOG=/tmp/server.log \
 *   BASE_URL=http://localhost:3000 npm run test:e2e:payments
 *
 * The mock checkout page has Pay and Cancel; Pay records the payment in
 * INTEGRATIONS_MOCK_FILE, where the server's mock Stripe and PayPal read it.
 * Screenshots go to ./e2e-shots/payments (or $SHOTS_DIR/payments).
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/payments";
const MOCK = process.env.INTEGRATIONS_MOCK_FILE;
const WHSEC = process.env.STRIPE_WEBHOOK_SECRET;
const SERVER_LOG = process.env.SERVER_LOG;
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!MOCK || !WHSEC) {
  console.error("Set INTEGRATIONS_MOCK_FILE and STRIPE_WEBHOOK_SECRET (the same values as the server).");
  process.exit(1);
}
fs.writeFileSync(MOCK, "");

const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const errors = [];
const check = (cond, msg) => {
  if (!cond) {
    errors.push(msg);
    console.log("FAIL:", msg);
  } else console.log("ok:", msg);
};
const seen = (loc, timeout = 8000) => loc.first().waitFor({ timeout }).then(() => true, () => false);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 15000, every = 300) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) return v;
    await sleep(every);
  }
}
const mockLog = () =>
  fs
    .readFileSync(MOCK, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
const serverLog = () => (SERVER_LOG ? fs.readFileSync(SERVER_LOG, "utf8") : "");

function stripeWebhook(event, secret = WHSEC) {
  const raw = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex");
  return fetch(`${BASE}/api/payments/stripe/webhook`, { method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${t},v1=${sig}` }, body: raw });
}
const paypalWebhook = (event) =>
  fetch(`${BASE}/api/payments/paypal/webhook`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event) });

(async () => {
  const stamp = Date.now().toString(36);

  /* ---------- A US business: a $100 service with a $25 deposit, and a $50 service paid in full ---------- */
  const email = `pay.${stamp}@example.com`;
  const [user] = await sql`insert into users (email, name) values (${email}, 'Owner Pay') returning id`;
  const slug = `e2e-pay-${stamp}`;
  // Times start at the next UTC midnight, so the first day shown has enough of them at any time of day.
  const toMidnight = Math.ceil((new Date().setUTCHours(24, 0, 0, 0) - Date.now()) / 60000);
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days, allow_pay_at_visit)
    values ('starter', ${user.id}, ${slug}, 'Paid Studio', 'UTC', 'US', 'USD', ${toMidnight}, 30, false, 30, false) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 0, 1440)`;
  const [ana] = await sql`insert into staff (business_id, name) values (${biz.id}, 'Ana') returning id`;
  const svc = async (s, name, price, deposit) => {
    const [row] = await sql`
      insert into services (business_id, slug, name, kind, duration_minutes, price_minor, deposit_minor)
      values (${biz.id}, ${s}, ${name}, 'one_on_one', 30, ${price}, ${deposit}) returning id`;
    await sql`insert into service_staff (service_id, staff_id) values (${row.id}, ${ana.id})`;
    return row;
  };
  await svc("colour", "Colour session", 10000, 2500);
  await svc("trim", "Trim", 5000, 0);
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;

  const browser = await chromium.launch();
  const watch = (pg, who) => {
    pg.on("pageerror", (e) => errors.push(`${who} pageerror: ${e.message}`));
    pg.on("console", (m) => {
      if (m.type() === "error" && !/404|Failed to load resource/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
  };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, timezoneId: "UTC" });
  await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const o = await ctx.newPage();
  watch(o, "owner");

  /* ---------- Before connecting: manual payment details only ---------- */
  const phone = (i) => `+1415555${String(1000 + i).padStart(4, "0")}`;
  const client = await browser.newContext({ ...devices["iPhone 13"], timezoneId: "UTC" });
  const c = await client.newPage();
  watch(c, "client");
  let n = 0;
  async function book(serviceSlug, name) {
    n++;
    const mail = `client${n}.${stamp}@example.com`;
    await c.goto(`${BASE}/${slug}/${serviceSlug}`);
    const slotBtn = c.locator("button", { hasText: /^\d{1,2}:\d{2}/ }).nth(n);
    await slotBtn.waitFor();
    await slotBtn.click();
    await c.getByRole("button", { name: "Continue" }).click();
    await c.getByLabel("Your name").fill(name);
    await c.locator("#phone").fill(phone(n));
    await c.locator("#email").fill(mail);
    await c.getByRole("button", { name: "Confirm booking" }).click();
    await c.waitForURL("**/b/**", { timeout: 15000 });
    const manage = new URL(c.url()).pathname.split("/")[2];
    const row = async () => (await sql`select * from bookings where manage_token = ${manage}`)[0];
    return { manage, mail, row, id: (await row()).id };
  }
  const b0 = await book("colour", "Before Connect");
  check(!(await c.getByTestId("pay-online").count()), "no online payment before an account is connected");
  check(await seen(c.getByText("$25 deposit due")), "booking page shows the $25.00 deposit due");

  /* ---------- Connect Stripe and PayPal from Integrations ---------- */
  await o.goto(`${BASE}/app/integrations`);
  await o.getByRole("link", { name: "Connect Stripe" }).click();
  await o.waitForURL("**/app/integrations?connected=stripe", { timeout: 15000 });
  check(await seen(o.getByText("Stripe is connected.")), "Stripe connected after onboarding");
  const [stripeConn] = await sql`select * from integration_connections where business_id = ${biz.id} and provider = 'stripe'`;
  check(/^acct_mock_/.test(stripeConn?.external_account_id || "") && stripeConn.status === "active", "Stripe account stored and active");
  check(mockLog().some((l) => l.type === "stripe_account_created" && l.country === "US"), "Stripe account created in the business's country");

  await o.getByRole("link", { name: "Connect PayPal" }).click();
  await o.waitForURL("**/app/integrations?connected=paypal", { timeout: 15000 });
  check(await seen(o.getByText("PayPal is connected.")), "PayPal connected after logging in");
  const [ppConn] = await sql`select * from integration_connections where business_id = ${biz.id} and provider = 'paypal'`;
  check(ppConn?.external_account_id === "MOCKPAYPALMERCHANT" && ppConn.account_label === "owner@paypal.test", "PayPal merchant ID and email stored");
  check(ppConn && ppConn.access_token_enc === null && ppConn.refresh_token_enc === null, "no PayPal tokens are kept");
  await o.screenshot({ path: `${SHOTS}/01-integrations.png`, fullPage: true });

  /* ---------- Stripe: pay a deposit by card ---------- */
  const b1 = await book("colour", "Card Payer");
  check(await seen(c.getByTestId("pay-online")), "booking page offers online payment");
  check(await seen(c.getByRole("button", { name: "Pay $25 by card" })), "card button shows the deposit");
  check(await seen(c.getByRole("button", { name: "Pay with PayPal" })), "PayPal button shown");
  await c.screenshot({ path: `${SHOTS}/02-pay-buttons.png`, fullPage: true });
  if (SERVER_LOG) {
    const ok = await until(() => {
      const log = serverLog();
      const i = log.indexOf(`[email] to=${b1.mail}`);
      return i >= 0 && /\$25: pay online from your booking page/.test(log.slice(i, i + 3000)) && /Pay \$25 online/.test(log.slice(i, i + 3000));
    });
    check(ok, "confirmation email says to pay the deposit online");
  }
  await c.getByRole("button", { name: "Pay $25 by card" }).click();
  await c.waitForURL("**/api/payments/mock/checkout**");
  const created = mockLog().find((l) => l.type === "stripe_checkout_created");
  check(created?.amount === 2500 && created?.currency === "USD" && created?.account === stripeConn.external_account_id && created?.name === "Deposit: Colour session", "Checkout Session: $25.00 USD on the business's account");
  await c.getByRole("button", { name: "Pay" }).click();
  await c.waitForURL(`**/b/${b1.manage}?pay=paid`);
  check(await seen(c.getByTestId("pay-flash").filter({ hasText: "Payment received" })), "back on the booking page: Payment received");
  check(await seen(c.getByText("Deposit paid")), "booking page shows Deposit paid");
  check(!(await c.getByTestId("pay-online").count()), "pay buttons gone once paid");
  const r1 = await b1.row();
  check(r1.payment_status === "deposit_paid" && r1.amount_paid_minor === 2500, "booking: deposit_paid, $25.00 paid");
  const [p1] = await sql`select * from payments where booking_id = ${b1.id}`;
  check(p1?.status === "paid" && /^pi_mock_/.test(p1.payment_ref || "") && p1.provider === "stripe", "payment row paid with the PaymentIntent");
  await c.screenshot({ path: `${SHOTS}/03-paid.png`, fullPage: true });

  // The webhook for the same session afterwards changes nothing.
  const replay = await stripeWebhook({ type: "checkout.session.completed", account: stripeConn.external_account_id, data: { object: { id: p1.external_id, payment_status: "paid", status: "complete", payment_intent: "pi_other" } } });
  check(replay.ok && (await b1.row()).amount_paid_minor === 2500, "a repeated paid event doesn't count the payment twice");

  /* ---------- PayPal: pay a full price ---------- */
  const b2 = await book("trim", "PayPal Payer");
  check(await seen(c.getByText("$50 due")), "full-price service shows $50 due (not 'deposit')");
  await c.getByRole("button", { name: "Pay with PayPal" }).click();
  await c.waitForURL("**/api/payments/mock/checkout**");
  const order = mockLog().find((l) => l.type === "paypal_order_created");
  check(order?.value === "50.00" && order?.currency === "USD" && order?.payee === "MOCKPAYPALMERCHANT", "PayPal order: 50.00 USD, payee is the business");
  await c.getByRole("button", { name: "Pay" }).click();
  await c.waitForURL(`**/b/${b2.manage}?pay=paid`);
  const r2 = await b2.row();
  check(r2.payment_status === "paid" && r2.amount_paid_minor === 5000, "booking: paid in full, $50.00");
  check(mockLog().some((l) => l.type === "paypal_captured" && l.id === order.id), "PayPal order captured");
  check(await seen(c.getByText(/^Paid$/)), "booking page shows Paid");

  /* ---------- Cancel at checkout, switch provider, finish by webhook ---------- */
  const b3 = await book("colour", "Changes Mind");
  await c.getByRole("button", { name: "Pay $25 by card" }).click();
  await c.waitForURL("**/api/payments/mock/checkout**");
  await c.getByRole("link", { name: "Cancel" }).click();
  await c.waitForURL(`**/b/${b3.manage}`);
  check((await b3.row()).payment_status === "due" && (await seen(c.getByTestId("pay-online"))), "cancelled checkout: still due, pay buttons still there");
  const [stripeOpen] = await sql`select * from payments where booking_id = ${b3.id} and provider = 'stripe'`;
  await c.getByRole("button", { name: "Pay with PayPal" }).click();
  await c.waitForURL("**/api/payments/mock/checkout**");
  check(mockLog().some((l) => l.type === "stripe_checkout_expired" && l.id === stripeOpen.external_id), "switching to PayPal closes the open Stripe checkout");
  check((await sql`select status from payments where id = ${stripeOpen.id}`)[0].status === "expired", "the Stripe attempt is marked expired");
  // The client approves at PayPal but never comes back; the webhook finishes it.
  const ppUrl = new URL(c.url());
  const approve = await fetch(`${BASE}/api/payments/mock/checkout`, {
    method: "POST",
    redirect: "manual",
    body: new URLSearchParams({ id: ppUrl.searchParams.get("id"), success: ppUrl.searchParams.get("success"), cancel: ppUrl.searchParams.get("cancel"), provider: "paypal" }),
  });
  check(approve.status === 303, "client approved at PayPal (didn't return)");
  check((await b3.row()).payment_status === "due", "not paid until captured");
  const wh = await paypalWebhook({ event_type: "CHECKOUT.ORDER.APPROVED", resource: { id: ppUrl.searchParams.get("id") } });
  check(wh.ok, "PayPal webhook accepted");
  const r3 = await until(async () => {
    const r = await b3.row();
    return r.payment_status === "deposit_paid" ? r : null;
  });
  check(r3?.amount_paid_minor === 2500, "webhook captured the PayPal order: deposit paid");

  /* ---------- Stripe: finished by webhook only ---------- */
  const b4 = await book("colour", "Webhook Payer");
  const start = await fetch(`${BASE}/api/payments/checkout`, { method: "POST", redirect: "manual", body: new URLSearchParams({ token: b4.manage, provider: "stripe" }) });
  check(start.status === 303 && /mock\/checkout/.test(start.headers.get("location") || ""), "checkout route sends the client to Stripe");
  const again = await fetch(`${BASE}/api/payments/checkout`, { method: "POST", redirect: "manual", body: new URLSearchParams({ token: b4.manage, provider: "stripe" }) });
  check(again.headers.get("location") === start.headers.get("location"), "a second click reuses the open checkout");
  const [p4] = await sql`select * from payments where booking_id = ${b4.id}`;
  check((await stripeWebhook({ type: "checkout.session.completed", data: { object: { id: p4.external_id, payment_status: "paid" } } }, "whsec_wrong")).status === 400, "webhook with a bad signature is refused");
  check((await b4.row()).payment_status === "due", "nothing changed after the forged webhook");
  const ok4 = await stripeWebhook({ type: "checkout.session.completed", account: stripeConn.external_account_id, data: { object: { id: p4.external_id, payment_status: "paid", status: "complete", payment_intent: "pi_from_webhook" } } });
  check(ok4.ok, "signed webhook accepted");
  const r4 = await b4.row();
  check(r4.payment_status === "deposit_paid" && r4.amount_paid_minor === 2500, "webhook marked the deposit paid");
  check((await sql`select payment_ref from payments where id = ${p4.id}`)[0].payment_ref === "pi_from_webhook", "payment row has the webhook's PaymentIntent");

  /* ---------- Stripe account not ready (account.updated) ---------- */
  await stripeWebhook({ type: "account.updated", account: stripeConn.external_account_id, data: { object: { id: stripeConn.external_account_id, charges_enabled: false, business_profile: { name: "Paid Studio LLC" } } } });
  check((await sql`select status, account_label from integration_connections where id = ${stripeConn.id}`)[0].status === "pending", "account.updated without charges: connection pending");
  await c.goto(`${BASE}/b/${b0.manage}`);
  check(!(await c.getByRole("button", { name: /by card/ }).count()) && (await seen(c.getByRole("button", { name: "Pay with PayPal" }))), "card payment hidden while Stripe isn't ready; PayPal still offered");
  await o.goto(`${BASE}/app/integrations`);
  check(await seen(o.getByRole("link", { name: "Finish Stripe setup" })), "owner sees Finish Stripe setup");
  await o.screenshot({ path: `${SHOTS}/04-stripe-pending.png`, fullPage: true });
  await o.getByRole("link", { name: "Finish Stripe setup" }).click();
  await o.waitForURL("**/app/integrations?connected=stripe", { timeout: 15000 });
  check((await sql`select status from integration_connections where id = ${stripeConn.id}`)[0].status === "active", "finishing setup makes Stripe active again");

  /* ---------- A currency PayPal doesn't take ---------- */
  await sql`update businesses set currency = 'PKR' where id = ${biz.id}`;
  await sql`update bookings set amount_due_minor = 250000 where id = ${b0.id}`;
  await c.goto(`${BASE}/b/${b0.manage}`);
  check((await seen(c.getByRole("button", { name: /by card/ }))) && !(await c.getByRole("button", { name: "Pay with PayPal" }).count()), "PKR business: card only, no PayPal");
  await o.goto(`${BASE}/app/integrations`);
  check(await seen(o.getByText("PayPal doesn't take payments in PKR")), "Integrations explains PayPal can't take PKR");
  await sql`update businesses set currency = 'USD' where id = ${biz.id}`;
  await sql`update bookings set amount_due_minor = 2500 where id = ${b0.id}`;

  /* ---------- Disconnect PayPal ---------- */
  await o.goto(`${BASE}/app/integrations`);
  const ppRow = o.getByTestId("connection").filter({ hasText: "owner@paypal.test" });
  await ppRow.getByRole("button", { name: "Disconnect" }).click();
  await ppRow.getByRole("button", { name: "Disconnect" }).click();
  check(await until(async () => (await sql`select count(*)::int n from integration_connections where business_id = ${biz.id} and provider = 'paypal'`)[0].n === 0), "PayPal disconnected");
  await c.goto(`${BASE}/b/${b0.manage}`);
  check(!(await c.getByRole("button", { name: "Pay with PayPal" }).count()), "no PayPal button after disconnecting");

  /* ---------- Activity log ---------- */
  const keys = new Set((await sql`select key from activity_events where business_id = ${biz.id}`).map((r) => r.key));
  check(["booking.payment_started", "booking.payment_received"].every((k) => keys.has(k)), "activity log has checkout started and payment received");

  await o.emulateMedia({ colorScheme: "dark" });
  await o.goto(`${BASE}/app/integrations`);
  await o.getByText("Payments").first().waitFor();
  await o.screenshot({ path: `${SHOTS}/05-dark.png`, fullPage: true });

  await browser.close();
  await sql.end();
  console.log(errors.length ? `\n${errors.length} FAILED:\n- ${errors.join("\n- ")}` : "\nALL GOOD");
  process.exit(errors.length ? 1 : 0);
})().catch(async (e) => {
  console.error(e);
  await sql.end().catch(() => {});
  process.exit(1);
});
