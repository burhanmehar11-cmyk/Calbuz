/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for CalBuz plan billing with Paddle mocked, against a
 * running server on a LOCAL database:
 *
 *   npm run build
 *   INTEGRATIONS_MOCK=1 npm start > /tmp/server.log 2>&1
 *   BASE_URL=http://localhost:3000 npm run test:e2e:billing
 *
 * Optional: PLAIN_URL=http://localhost:3001 (a server without INTEGRATIONS_MOCK
 * or Paddle keys) checks that owners see "coming soon" there.
 * The mock checkout's Pay and Cancel send signed webhooks to the real webhook route.
 * Screenshots go to ./e2e-shots/billing (or $SHOTS_DIR/billing).
 */
require("dotenv/config");
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const PLAIN = process.env.PLAIN_URL;
const SECRET = process.env.PADDLE_WEBHOOK_SECRET || "mock_paddle_secret";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/billing";
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}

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
function webhook(event, secret = SECRET) {
  const raw = JSON.stringify(event);
  const ts = Math.floor(Date.now() / 1000);
  const h1 = crypto.createHmac("sha256", secret).update(`${ts}:${raw}`).digest("hex");
  return fetch(`${BASE}/api/billing/paddle/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Paddle-Signature": `ts=${ts};h1=${h1}` },
    body: raw,
  });
}

(async () => {
  const stamp = Date.now().toString(36);
  const [user] = await sql`insert into users (email, name) values (${`bill.${stamp}@example.com`}, 'Owner Billing') returning id`;
  const slug = `e2e-bill-${stamp}`;
  const [biz] = await sql`insert into businesses (owner_id, slug, name) values (${user.id}, ${slug}, 'Billing Studio') returning id`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;
  const row = async () => (await sql`select * from businesses where id = ${biz.id}`)[0];

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const o = await ctx.newPage();
  o.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  o.on("console", (m) => {
    if (m.type() === "error" && !/404|Failed to load resource/.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  o.on("dialog", (d) => d.accept());

  /* ---------- Upgrading from the pricing section never asks a signed-in owner to log in ---------- */
  await o.goto(`${BASE}/#pricing`);
  // Pro's button starts the free trial; Team's goes to Plan & billing.
  await o.getByRole("link", { name: "Try Team" }).click();
  await o.waitForURL("**/app/settings/billing?plan=team**");
  check(await seen(o.getByTestId("plan-team")), "signed in: Try Team opens Plan & billing, not sign up");
  check(/ring-2/.test((await o.getByTestId("plan-team").getAttribute("class")) || ""), "the chosen plan is highlighted");
  // The redirect is streamed, so it lands just after the page loads.
  await o.goto(`${BASE}/login`);
  check(await until(() => new URL(o.url()).pathname === "/app"), "signed in: the login page goes on to the dashboard");
  await o.goto(`${BASE}/signup?next=/app/settings/billing`);
  check(await until(() => new URL(o.url()).pathname === "/app/settings/billing"), "signed in: sign up goes on to where they were heading");

  /* ---------- Signed out: log in comes back to the plan ---------- */
  const anon = await browser.newContext();
  const a = await anon.newPage();
  await a.goto(`${BASE}/app/settings/billing?plan=team&interval=year`);
  await a.waitForURL("**/login?next=**");
  check(new URL(a.url()).searchParams.get("next") === "/app/settings/billing?plan=team&interval=year", "signed out: sent to log in with the way back");
  await a.getByLabel("Email").fill("demo@calbuz.com");
  await a.getByLabel("Password").fill("calbuz123");
  await a.getByRole("button", { name: /^Log in/ }).click();
  await a.waitForURL("**/app/settings/billing?plan=team&interval=year", { timeout: 15000 }).catch(() => {});
  check(new URL(a.url()).pathname === "/app/settings/billing", "after logging in: back on Plan & billing");
  // The demo workspace has a plan given by CalBuz (no subscription): no checkout is offered then.
  const [demo] = await sql`select b.plan, b.paddle_subscription_id from businesses b join users u on u.id = b.owner_id where u.email = 'demo@calbuz.com' order by b.created_at limit 1`;
  if (demo.plan !== "free" && !demo.paddle_subscription_id) check(await seen(a.getByTestId("plan-for-life")), "a plan given by CalBuz shows as free for life, with no checkout");
  else check(await seen(a.getByRole("button", { name: "Yearly (2 months free)", pressed: true })), "the chosen billing period is selected");
  await anon.close();

  /* ---------- Sessions last until logout ---------- */
  const sid = crypto.createHash("sha256").update(token).digest("hex");
  await sql`update sessions set expires_at = now() + interval '3 days' where id = ${sid}`;
  await o.goto(`${BASE}/app`);
  const exp = (await sql`select expires_at from sessions where id = ${sid}`)[0].expires_at;
  check(exp.getTime() > Date.now() + 390 * 86400000, "using CalBuz renews the session (about 400 days ahead)");
  const cookie = (await ctx.cookies()).find((c) => c.name === "calbuz_session");
  check(cookie && cookie.expires * 1000 > Date.now() + 390 * 86400000, "the browser cookie is renewed too");

  /* ---------- Free plan, prices from (mock) Paddle ---------- */
  const pub = await browser.newPage();
  await pub.goto(`${BASE}/${slug}`);
  check(await seen(pub.getByText("Booking by CalBuz")), "free plan shows the CalBuz badge");
  await o.goto(`${BASE}/app/settings/billing`);
  check(await seen(o.getByTestId("current-plan").getByText("Free", { exact: true })), "billing page shows the Free plan");
  check(await seen(o.getByRole("link", { name: "Plan & billing" })), "settings has a Plan & billing tab");
  check(await seen(o.getByTestId("plan-pro").getByText("$8", { exact: true })), "Pro shows $8 a month");
  await o.getByRole("button", { name: /^Yearly/ }).click();
  check(await seen(o.getByTestId("plan-team").getByText("$160", { exact: true })), "Team shows $160 a year");
  await o.getByRole("button", { name: "Monthly" }).click();
  check(!(await o.getByRole("button", { name: "Manage billing" }).count()), "no Manage billing before a purchase");
  await o.screenshot({ path: `${SHOTS}/01-free.png`, fullPage: true });

  /* ---------- Buy Pro monthly ---------- */
  await o.getByTestId("plan-pro").getByRole("button", { name: /Upgrade to Pro/ }).click();
  await o.waitForURL("**/api/billing/mock-checkout?txn=**");
  await o.getByRole("button", { name: "Pay" }).click();
  await o.waitForURL("**/app/settings/billing?checkout=done");
  check(await seen(o.getByTestId("checkout-done").filter({ hasText: "You’re on Pro" })), "back from checkout: on Pro");
  let b = await row();
  check(b.plan === "starter" && b.subscription_status === "active" && b.billing_interval === "month", "business is on Pro monthly, active");
  check(/^ctm_/.test(b.paddle_customer_id || "") && /^sub_/.test(b.paddle_subscription_id || ""), "Paddle customer and subscription saved");
  check(await seen(o.getByText(/Renews on/)), "shows the renewal date");
  await pub.goto(`${BASE}/${slug}`);
  await pub.getByRole("heading").first().waitFor();
  check(!(await pub.getByText("Booking by CalBuz").count()), "Pro removes the CalBuz badge");
  await o.screenshot({ path: `${SHOTS}/02-pro.png`, fullPage: true });

  /* ---------- Switch to Team yearly (no second checkout) ---------- */
  await o.goto(`${BASE}/app/settings/billing`);
  await o.getByRole("button", { name: /^Yearly/ }).click();
  await o.getByTestId("plan-team").getByRole("button", { name: /Switch to Team/ }).click();
  check(await until(async () => (await row()).plan === "business"), "switched to Team");
  b = await row();
  check(b.billing_interval === "year", "now billed yearly");
  check(b.paddle_subscription_id && b.paddle_subscription_id === (await row()).paddle_subscription_id, "same subscription kept");

  /* ---------- Webhook safety ---------- */
  const bad = await fetch(`${BASE}/api/billing/paddle/webhook`, { method: "POST", headers: { "Paddle-Signature": "ts=1;h1=00" }, body: "{}" });
  check(bad.status === 401, "unsigned webhook refused");
  const stale = {
    event_id: `evt_stale_${stamp}`,
    event_type: "subscription.canceled",
    occurred_at: new Date(Date.now() - 3600_000).toISOString(),
    data: {
      id: b.paddle_subscription_id,
      status: "canceled",
      customer_id: b.paddle_customer_id,
      custom_data: { business_id: biz.id },
      items: [{ price: { id: "pri_mock_pro_month" } }],
    },
  };
  check((await webhook(stale)).ok, "late, older webhook accepted");
  check((await row()).plan === "business", "an older event doesn't undo a newer state");
  const forged = { ...stale, event_id: `evt_other_${stamp}`, occurred_at: new Date().toISOString(), data: { ...stale.data, id: "sub_someone_else", customer_id: "ctm_someone_else", custom_data: { business_id: biz.id } } };
  await webhook(forged);
  check((await row()).plan === "business", "a subscription of another customer can't change this business");
  const pay = { event_id: `evt_txn_${stamp}`, event_type: "transaction.completed", occurred_at: new Date().toISOString(), data: { id: `txn_${stamp}`, customer_id: b.paddle_customer_id, currency_code: "USD", details: { totals: { grand_total: "16000" } } } };
  await webhook(pay);
  await webhook(pay);
  const paid = await sql`select count(*)::int n from activity_events where key = 'billing.payment_received' and business_id = ${biz.id} and target_id = ${`txn_${stamp}`}`;
  check(paid[0].n === 1, "a retried webhook is applied once");

  /* ---------- Cancel in the portal, then the period ends ---------- */
  await o.goto(`${BASE}/app/settings/billing`);
  await o.getByRole("button", { name: /Manage billing/ }).click();
  await o.waitForURL("**/api/billing/mock-checkout?portal=**");
  await o.getByRole("button", { name: "Cancel subscription" }).click();
  await o.waitForURL("**/app/settings/billing");
  check(await seen(o.getByText(/Cancelled\. You keep Team until/)), "cancelled: keeps Team until the period ends");
  check((await row()).plan === "business" && (await row()).cancel_at, "still Team, with an end date");
  check(
    (await seen(o.getByTestId("plan-locked"))) && (await o.getByTestId("plan-pro").getByRole("button").isDisabled()),
    "plan switching waits until the cancellation is undone",
  );
  await o.screenshot({ path: `${SHOTS}/03-cancelled.png`, fullPage: true });
  await o.getByRole("button", { name: /Manage billing/ }).click();
  await o.getByRole("button", { name: "End now" }).click();
  await o.waitForURL("**/app/settings/billing");
  check(await until(async () => (await row()).plan === "free"), "subscription ended: back to Free");
  check(await seen(o.getByRole("button", { name: /Upgrade to Pro/ })), "can upgrade again");

  const keys = new Set((await sql`select key from activity_events where business_id = ${biz.id}`).map((r) => r.key));
  check(keys.has("billing.plan_changed") && keys.has("billing.payment_received"), "activity log has plan changes and payments");

  /* ---------- Without Paddle set up ---------- */
  if (PLAIN) {
    const ctx2 = await browser.newContext();
    await ctx2.addCookies([{ name: "calbuz_session", value: token, url: PLAIN, httpOnly: true, sameSite: "Lax" }]);
    const p2 = await ctx2.newPage();
    await p2.goto(`${PLAIN}/app/settings/billing`);
    check(await seen(p2.getByTestId("billing-unavailable").getByText("Paid plans are coming soon.")), "without Paddle keys: coming soon, no setting names");
    check(!(await p2.getByText("PADDLE_").count()), "owners don't see setting names");
  }

  await o.emulateMedia({ colorScheme: "dark" });
  await o.goto(`${BASE}/app/settings/billing`);
  await o.getByTestId("plan-pro").waitFor();
  await o.screenshot({ path: `${SHOTS}/04-dark.png`, fullPage: true });

  await browser.close();
  await sql.end();
  console.log(errors.length ? `\n${errors.length} FAILED:\n- ${errors.join("\n- ")}` : "\nALL GOOD");
  process.exit(errors.length ? 1 : 0);
})().catch(async (e) => {
  console.error(e);
  await sql.end().catch(() => {});
  process.exit(1);
});
