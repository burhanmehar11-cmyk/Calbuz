/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for direct payments: the business adds its own payment
 * links and accounts, the client pays them and taps "I've paid", and the
 * owner confirms or marks it not received. Runs against a server on a LOCAL
 * database, WITHOUT the Stripe and PayPal keys (so those cards say "Coming soon"):
 *
 *   npm run build && npm start > /tmp/server.log 2>&1
 *   SERVER_LOG=/tmp/server.log BASE_URL=http://localhost:3000 npm run test:e2e:manual-payments
 *
 * Screenshots go to ./e2e-shots/manual-payments (or $SHOTS_DIR/manual-payments).
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/manual-payments";
const SERVER_LOG = process.env.SERVER_LOG;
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
const serverLog = () => (SERVER_LOG ? fs.readFileSync(SERVER_LOG, "utf8") : "");

async function makeOwner(stamp, tag) {
  const [user] = await sql`insert into users (email, name) values (${`${tag}.${stamp}@example.com`}, ${`Owner ${tag}`}) returning id`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;
  return { user, token };
}

(async () => {
  const stamp = Date.now().toString(36);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "calbuz-e2e-"));

  /* ---------- A Lahore salon in PKR: Rs 2,000 colour with a Rs 500 deposit, and a Rs 1,500 cut paid in full ---------- */
  const { user, token } = await makeOwner(stamp, "direct");
  const slug = `e2e-direct-${stamp}`;
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days, allow_pay_at_visit)
    values ('starter', ${user.id}, ${slug}, 'Sana Salon', 'Asia/Karachi', 'PK', 'PKR', 0, 30, false, 30, false) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 0, 1440)`;
  const [sana] = await sql`insert into staff (business_id, name) values (${biz.id}, 'Sana') returning id`;
  const svc = async (s, name, price, deposit) => {
    const [row] = await sql`
      insert into services (business_id, slug, name, kind, duration_minutes, price_minor, deposit_minor)
      values (${biz.id}, ${s}, ${name}, 'one_on_one', 30, ${price}, ${deposit}) returning id`;
    await sql`insert into service_staff (service_id, staff_id) values (${row.id}, ${sana.id})`;
    return row;
  };
  await svc("colour", "Colour", 200000, 50000);
  await svc("cut", "Cut", 150000, 0);

  const browser = await chromium.launch();
  const watch = (pg, who) => {
    pg.on("pageerror", (e) => errors.push(`${who} pageerror: ${e.message}`));
    pg.on("console", (m) => {
      if (m.type() === "error" && !/404|Failed to load resource/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
  };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, timezoneId: "Asia/Karachi" });
  await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const o = await ctx.newPage();
  watch(o, "owner");
  o.on("dialog", (d) => d.accept());

  /* ---------- Integrations: Stripe and PayPal say Coming soon; add the salon's own methods ---------- */
  await o.goto(`${BASE}/app/integrations`);
  const panel = o.getByTestId("payment-methods");
  await panel.waitFor();
  const card = (name) => o.locator("li").filter({ has: o.getByRole("heading", { name, exact: true }) });
  check(await seen(card("Stripe").getByText("Coming soon")), "Stripe card says Coming soon without platform keys");
  check(await seen(card("PayPal").getByText("Coming soon")), "PayPal card says Coming soon without platform keys");
  check(!(await o.getByText("STRIPE_SECRET_KEY").count()) && !(await o.getByText("PAYPAL_CLIENT_ID").count()), "owners don't see server variable names");

  async function addMethod({ kind, label, value, accountName }) {
    if (!(await o.getByTestId("method-form").count())) await panel.getByTestId("add-method").click();
    const form = o.getByTestId("method-form");
    await form.locator("#pm-kind").selectOption(kind);
    if (label !== undefined) await form.locator("#pm-label").fill(label);
    await form.locator("#pm-value").fill(value);
    if (accountName !== undefined) await form.locator("#pm-name").fill(accountName);
    await form.getByRole("button", { name: "Add", exact: true }).click();
    // Saved (the form closes) or refused (an error shows).
    await until(async () => !(await o.getByTestId("method-form").count()) || (await form.getByRole("alert").count()) > 0, 10000, 100);
  }
  check((await panel.locator("#pm-kind option").count()) === 0, "add form is closed until asked for");
  await panel.getByTestId("add-method").click();
  check((await panel.locator("#pm-kind option").first().textContent()) === "JazzCash", "Pakistani wallets are offered first");
  await addMethod({ kind: "jazzcash", value: "042 3571234", accountName: "Sana Malik" });
  check(await seen(o.getByRole("alert").filter({ hasText: "Pakistani mobile number" })), "a landline is refused for JazzCash");
  check((await o.locator("#pm-name").inputValue()) === "Sana Malik", "typed values stay after an error");
  await addMethod({ kind: "jazzcash", value: "0300 1234567", accountName: "Sana Malik" });
  check(await seen(panel.getByTestId("method").filter({ hasText: "0300 1234567" })), "JazzCash added, shown in local style");
  await addMethod({ kind: "bank", label: "Meezan Bank", value: "PK36SCBL0000001123456702", accountName: "Sana Salon" });
  await addMethod({ kind: "stripe_link", value: "https://buy.stripe.com/test_e2e123" });
  await addMethod({ kind: "paypal_me", value: "paypal.me/sanasalon" });
  check(await until(async () => (await sql`select count(*)::int n from payment_methods where business_id = ${biz.id}`)[0].n === 4), "four methods saved");
  await addMethod({ kind: "jazzcash", value: "03001234567", accountName: "Sana Malik" });
  check(await seen(o.getByRole("alert").filter({ hasText: "already added" })), "the same account can't be added twice");
  await o.getByTestId("method-form").getByRole("button", { name: "Cancel" }).click();
  const bank = (await sql`select value from payment_methods where business_id = ${biz.id} and kind = 'bank'`)[0];
  check(bank?.value === "PK36 SCBL 0000 0011 2345 6702", "IBAN stored in groups of four");
  await o.screenshot({ path: `${SHOTS}/01-integrations.png`, fullPage: true });

  /* ---------- The client books and sees how to pay ---------- */
  const client = await browser.newContext({ ...devices["iPhone 13"], timezoneId: "Asia/Karachi" });
  const c = await client.newPage();
  watch(c, "client");
  let n = 0;
  async function book(serviceSlug, name) {
    n++;
    await c.goto(`${BASE}/${slug}/${serviceSlug}`);
    // The current day can have just one slot left near midnight.
    await c.locator('button[role="option"]:enabled').nth(1).click();
    const slotBtn = c.locator("button", { hasText: /^\d{1,2}:\d{2}/ }).nth(n);
    await slotBtn.waitFor();
    await slotBtn.click();
    await c.getByRole("button", { name: "Continue" }).click();
    await c.getByLabel("Your name").fill(name);
    await c.locator("#phone").fill(`0321 450000${n}`);
    const email = c.locator("#email");
    if (await email.count()) await email.fill(`direct${n}.${stamp}@example.com`);
    await c.getByRole("button", { name: "Confirm booking" }).click();
    await c.waitForURL("**/b/**", { timeout: 15000 });
    const manage = new URL(c.url()).pathname.split("/")[2];
    const row = async () => (await sql`select * from bookings where manage_token = ${manage}`)[0];
    return { manage, row, id: (await row()).id, code: (await row()).code };
  }
  const b1 = await book("colour", "Ayesha Khan");
  const pay = c.getByTestId("pay-direct");
  check(await seen(pay), "booking page shows how to pay the salon directly");
  check(await seen(c.getByText("Rs 500 deposit due")), "payment row shows the Rs 500 deposit due");
  check((await pay.getByTestId("pay-method").count()) === 4, "all four methods listed");
  check(await seen(pay.getByText("0300 1234567")), "JazzCash number shown");
  check(await seen(pay.getByText("Account name: Sana Malik")), "account name shown");
  check(await seen(pay.getByText("PK36 SCBL 0000 0011 2345 6702")), "IBAN shown");
  const stripeHref = await pay.getByTestId("pay-method").filter({ hasText: "Stripe" }).getByRole("link", { name: /Pay/ }).getAttribute("href");
  check(stripeHref?.includes(`client_reference_id=calbuz-${b1.code}`), "Stripe Payment Link carries the booking code");
  const ppHref = await pay.getByTestId("pay-method").filter({ hasText: "PayPal" }).getByRole("link", { name: /Pay/ }).getAttribute("href");
  check(ppHref === "https://paypal.me/sanasalon", "PayPal.me link has no amount for PKR (PayPal doesn't take it)");
  check(!(await c.getByTestId("pay-online").count()), "no Stripe/PayPal checkout without platform keys");
  check(/How to pay Rs 500/.test(serverLog()) || !SERVER_LOG, "confirmation email points the client to how to pay");
  await c.screenshot({ path: `${SHOTS}/02-how-to-pay.png`, fullPage: true });

  /* ---------- "I've paid", with a fake screenshot first ---------- */
  const fake = path.join(tmp, "receipt.png");
  fs.writeFileSync(fake, "<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");
  const form = c.getByTestId("claim-form");
  await form.locator("#claim-method").selectOption({ label: "JazzCash" });
  await form.locator("#claim-ref").fill("TX778899");
  await form.locator("#claim-proof").setInputFiles(fake);
  await form.getByTestId("claim-submit").click();
  check(await seen(form.getByRole("alert").filter({ hasText: "JPG, PNG or WebP" })), "a file that isn't an image is refused");
  check((await form.locator("#claim-ref").inputValue()) === "TX778899", "transaction ID stays after the error");
  const real = path.join(tmp, "receipt-real.png");
  await c.screenshot({ path: real });
  await form.locator("#claim-proof").setInputFiles(real);
  await form.getByTestId("claim-submit").click();
  check(await seen(c.getByTestId("claim-waiting")), "client sees that the salon is checking the payment");
  check(!(await c.getByTestId("pay-direct").count()), "methods are hidden while the claim is checked");
  const [claim1] = await sql`select * from payment_claims where booking_id = ${b1.id}`;
  check(claim1?.status === "pending" && claim1.amount_minor === 50000 && claim1.method_label === "JazzCash", "pending claim for Rs 500 by JazzCash");
  check(claim1?.reference === "TX778899" && claim1.proof_type === "image/png" && claim1.proof?.length > 1000, "reference and PNG screenshot stored");
  check(!SERVER_LOG || (await until(() => /Payment to check: Ayesha Khan, Rs 500/.test(serverLog()))), "owner gets a payment-to-check email");
  await c.screenshot({ path: `${SHOTS}/03-waiting.png`, fullPage: true });

  /* ---------- The screenshot is the owner's only ---------- */
  const proofUrl = `${BASE}/app/payments/proof/${claim1.id}`;
  const mine = await fetch(proofUrl, { headers: { Cookie: `calbuz_session=${token}` }, redirect: "manual" });
  check(mine.status === 200 && mine.headers.get("content-type") === "image/png" && /private/.test(mine.headers.get("cache-control") || ""), "owner can open the screenshot (private, PNG)");
  const anon = await fetch(proofUrl, { redirect: "manual" });
  check(anon.status !== 200, "the screenshot needs a login");
  const other = await makeOwner(stamp, "other");
  const [otherBiz] = await sql`insert into businesses (owner_id, slug, name) values (${other.user.id}, ${`e2e-other-${stamp}`}, 'Other') returning id`;
  check(!!otherBiz, "second business made");
  const theirs = await fetch(proofUrl, { headers: { Cookie: `calbuz_session=${other.token}` }, redirect: "manual" });
  check(theirs.status === 404, "another business can't open it");

  /* ---------- Owner: Today banner, Payments to check, Not received ---------- */
  await o.goto(`${BASE}/app`);
  check(await seen(o.getByTestId("claims-banner").filter({ hasText: "1 client says they paid" })), "Today shows the payment to check");
  await o.getByTestId("claims-banner").click();
  await o.waitForURL("**/app/bookings?view=payments");
  const claimBox = o.getByTestId("payment-claim");
  check(await seen(claimBox.filter({ hasText: "Ayesha Khan says they paid Rs 500 by JazzCash" })), "claim shows who, how much and how");
  check(await seen(claimBox.getByText("TX778899")), "claim shows the transaction ID");
  check(await seen(o.getByRole("link", { name: /Payments to check/ })), "Payments to check tab is shown");
  check(
    !(await o.locator("li").filter({ has: claimBox }).getByRole("button", { name: /Deposit received/ }).count()),
    "no separate Deposit received while a claim is open",
  );
  await o.screenshot({ path: `${SHOTS}/04-owner-check.png`, fullPage: true });
  await claimBox.getByRole("button", { name: /Not received/ }).click();
  check(await until(async () => (await sql`select status from payment_claims where id = ${claim1.id}`)[0].status === "rejected"), "owner marks it not received");
  check((await b1.row()).payment_status === "due", "booking still due after Not received");

  /* ---------- Client tries again; owner confirms ---------- */
  await c.goto(`${BASE}/b/${b1.manage}`);
  check(await seen(c.getByTestId("claim-rejected").filter({ hasText: "couldn’t find your payment by JazzCash" })), "client is told the payment wasn't found");
  await c.screenshot({ path: `${SHOTS}/05-not-found.png`, fullPage: true });
  await c.getByTestId("claim-form").locator("#claim-method").selectOption({ label: "Meezan Bank" });
  await c.getByTestId("claim-form").locator("#claim-ref").fill("IBFT-5521");
  await c.getByTestId("claim-submit").click();
  check(await seen(c.getByTestId("claim-waiting")), "second claim sent");
  await o.goto(`${BASE}/app/bookings?view=payments`);
  await claimBox.getByRole("button", { name: /Confirm payment/ }).click();
  check(await until(async () => (await b1.row()).payment_status === "deposit_paid"), "confirming the deposit makes the booking deposit paid");
  check((await b1.row()).amount_paid_minor === 50000, "Rs 500 recorded as paid");
  check(await seen(o.getByText("No payments to check.")), "nothing left to check");
  await c.goto(`${BASE}/b/${b1.manage}`);
  check(await seen(c.getByText("Deposit paid")), "client sees Deposit paid");
  check(!(await c.getByTestId("pay-direct").count()) && !(await c.getByTestId("claim-waiting").count()), "no pay section once paid");

  /* ---------- Full price: confirming makes it paid; the owner's own button too ---------- */
  const b2 = await book("cut", "Bilal Ahmed");
  check(await seen(c.getByText("Rs 1,500 due")), "full-price booking says Rs 1,500 due");
  await c.getByTestId("claim-form").locator("#claim-method").selectOption({ label: "PayPal.me" });
  await c.getByTestId("claim-submit").click();
  await c.getByTestId("claim-waiting").waitFor();
  const [claim2] = await sql`select id from payment_claims where booking_id = ${b2.id}`;
  await o.goto(`${BASE}/app/bookings?view=payments`);
  await claimBox.getByRole("button", { name: /Confirm payment/ }).click();
  check(await until(async () => (await b2.row()).payment_status === "paid"), "confirming the full price makes the booking paid");
  check((await sql`select status from payment_claims where id = ${claim2.id}`)[0].status === "confirmed", "claim marked confirmed");
  const b3 = await book("cut", "Hina Raza");
  await o.goto(`${BASE}/app/bookings`);
  const row3 = o.locator("li").filter({ hasText: "Hina Raza" }).first();
  check(await seen(row3.getByText("Payment due")), "list says Payment due (not Deposit due) for a full price");
  await row3.locator("summary").click();
  await row3.getByRole("button", { name: /Payment received/ }).click();
  check(await until(async () => (await b3.row()).payment_status === "paid"), "owner's Payment received on a full price makes it paid");

  /* ---------- Removing a method ---------- */
  await o.goto(`${BASE}/app/integrations`);
  await panel.getByTestId("method").filter({ hasText: "PayPal.me" }).getByRole("button", { name: /Remove/ }).click();
  check(await until(async () => (await sql`select count(*)::int n from payment_methods where business_id = ${biz.id}`)[0].n === 3), "method removed");
  const b4 = await book("colour", "Zara Ali");
  await c.getByTestId("pay-direct").waitFor();
  check((await c.getByTestId("pay-method").count()) === 3 && !(await c.getByTestId("pay-method").filter({ hasText: "PayPal" }).count()), "client no longer sees it");
  check((await sql`select method_label from payment_claims where id = ${claim2.id}`)[0].method_label === "PayPal.me", "old claim keeps the method's name");
  check(!!b4, "fourth booking made");

  /* ---------- Activity log ---------- */
  const keys = new Set((await sql`select key from activity_events where business_id = ${biz.id}`).map((r) => r.key));
  check(
    ["booking.payment_claimed", "booking.payment_confirmed", "booking.payment_rejected", "payment_method.added", "booking.payment_recorded"].every((k) => keys.has(k)),
    "activity log has claim, confirm, reject, method added and recorded",
  );

  await o.emulateMedia({ colorScheme: "dark" });
  await o.goto(`${BASE}/app/integrations`);
  await panel.waitFor();
  await o.screenshot({ path: `${SHOTS}/06-dark.png`, fullPage: true });

  await browser.close();
  await sql.end();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(errors.length ? `\n${errors.length} FAILED:\n- ${errors.join("\n- ")}` : "\nALL GOOD");
  process.exit(errors.length ? 1 : 0);
})().catch(async (e) => {
  console.error(e);
  await sql.end().catch(() => {});
  process.exit(1);
});
