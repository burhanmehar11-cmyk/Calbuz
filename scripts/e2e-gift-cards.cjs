/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for gift cards, against a running server on a LOCAL database. Emails are read from its log.
 *
 *   npm run build
 *   CRON_SECRET=e2e-cron CALBUZ_TEST_CLOCK=1 npm start > /tmp/server.log 2>&1
 *   SERVER_LOG=/tmp/server.log CRON_SECRET=e2e-cron BASE_URL=http://localhost:3000 npm run test:e2e:gift-cards
 *
 * Screenshots go to ./e2e-shots/gift-cards (or $SHOTS_DIR/gift-cards).
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const openMenu = require("./open-menu.cjs");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;
const pickDay = require("./pick-day.cjs");

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SERVER_LOG = process.env.SERVER_LOG;
const CRON = process.env.CRON_SECRET;
const SHOTS = `${process.env.SHOTS_DIR || "e2e-shots"}/gift-cards`;
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!CRON || !SERVER_LOG) {
  console.error("Set CRON_SECRET and SERVER_LOG.");
  process.exit(1);
}
fs.mkdirSync(SHOTS, { recursive: true });

const sql = postgres(process.env.DATABASE_URL, { max: 2 });
const errors = [];
const check = (cond, msg) => {
  if (!cond) errors.push(msg);
  console.log(cond ? "ok:" : "FAIL:", msg);
};
async function until(fn, timeout = 15000) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 150));
  }
}
const seen = (l, timeout = 10000) => l.first().waitFor({ timeout }).then(() => true, () => false);
const mails = (to) =>
  fs
    .readFileSync(SERVER_LOG, "utf8")
    .split(/\[email(?:-from)?\] to=/)
    .slice(1)
    .filter((m) => m.startsWith(`${to} subject=`))
    .map((m) => ({ subject: (m.match(/subject="([^"]*)"/) || [])[1], text: m.slice(0, 2500) }));
const got = (to, subject) => until(() => mails(to).filter((m) => m.subject?.startsWith(subject)).at(-1));

(async () => {
  const stamp = Date.now().toString(36);
  const token = () => crypto.randomBytes(18).toString("base64url");
  const mail = (name) => `${name.toLowerCase()}.${stamp}@example.com`;
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

  /** Open 9 to 17 every day. `known`: old enough, with a visit behind it, to email people who never wrote to it. */
  async function business(name, plan, { known = true, ...more } = {}) {
    const [user] = await sql`insert into users (email, name) values (${mail(`owner-${name}`)}, 'Owner Gift') returning id`;
    const row = {
      plan, owner_id: user.id, slug: `e2e-gift-${name}-${stamp}`, name: "Corner Studio", timezone: "UTC", country: "GB", currency: "GBP", contact_mode: "email",
      min_notice_minutes: 0, slot_increment_minutes: 60, friday_break_enabled: false, booking_window_days: 60, allow_pay_at_visit: true,
      ...(known ? { created_at: new Date(Date.now() - 5 * 86400000) } : {}), ...more,
    };
    const [b] = await sql`insert into businesses ${sql(row)} returning id`;
    for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${b.id}, ${d}, 540, 1020)`;
    const service = async (path, title, over = {}) => {
      const s = { business_id: b.id, slug: path, name: title, kind: "one_on_one", capacity: 1, duration_minutes: 60, price_minor: 5000, deposit_minor: 0, max_per_day: null, ...over };
      return (await sql`insert into services ${sql(s)} returning id`)[0].id;
    };
    const last = async () => (await sql`select * from bookings where business_id = ${b.id} order by code desc limit 1`)[0];
    const card = async (number) => (await sql`select * from gift_cards where business_id = ${b.id} and number = ${number}`)[0];
    if (known) {
      const old = await service("old", "Old visit", { active: false });
      const [c] = await sql`insert into clients (business_id, name, email) values (${b.id}, 'Old Client', ${mail(`old-${name}`)}) returning id`;
      await sql`insert into bookings (business_id, service_id, client_id, code, manage_token, start_at, end_at, status, source, confirmation_email_at, owner_notified_at)
        values (${b.id}, ${old}, ${c.id}, 1001, ${token()}, now() - interval '3 days', now() - interval '3 days' + interval '1 hour', 'confirmed', 'online', now(), now())`;
    }
    return { id: b.id, slug: row.slug, url: `${BASE}/${row.slug}`, owner: user.id, ownerMail: mail(`owner-${name}`), service, last, card };
  }
  /** What a card's history adds up to: always its balance. */
  const added = async (id) => (await sql`select coalesce(sum(amount_minor), 0)::int as n from gift_card_entries where card_id = ${id}`)[0].n;

  const browser = await chromium.launch();
  /** Every address any page asked for: a code must never be in one. */
  const asked = [];
  const watch = (page, who) => {
    page.setDefaultTimeout(12000);
    page.on("dialog", (d) => d.accept());
    page.on("request", (r) => asked.push(r.url()));
    page.on("pageerror", (e) => errors.push(`${who} pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
    return page;
  };
  let visitors = 0;
  const visitor = async (who, device = devices["iPhone 13"]) =>
    watch(await (await browser.newContext({ timezoneId: "UTC", ...device, extraHTTPHeaders: { "x-forwarded-for": `203.0.113.${(Date.now() % 200) + (visitors++ % 50)}` } })).newPage(), who);
  async function signedIn(userId, device = { viewport: { width: 1280, height: 900 } }) {
    const secret = crypto.randomBytes(32).toString("base64url");
    await sql`insert into sessions (id, user_id, expires_at, auth_method) values (${crypto.createHash("sha256").update(secret).digest("hex")}, ${userId}, now() + interval '1 day', 'password')`;
    const ctx = await browser.newContext({ ...device, timezoneId: "UTC" });
    await ctx.addCookies([{ name: "calbuz_session", value: secret, url: BASE, httpOnly: true, sameSite: "Lax" }]);
    return watch(await ctx.newPage(), "owner");
  }
  const cron = async (now) => {
    const r = await fetch(`${BASE}/api/cron/reminders${now ? `?now=${now.toISOString()}` : ""}`, { headers: { authorization: `Bearer ${CRON}` } });
    if (!r.ok) errors.push(`the daily job answered ${r.status}`);
    return r.json();
  };
  const fits = async (page) => (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0;

  /** To the last step of a booking: day n (counting free days), the given time. */
  async function details(page, b, service, n, time, who) {
    await page.goto(`${b.url}/${service}`);
    await pickDay(page, n);
    await page.getByTestId("times").getByRole("button", { name: new RegExp(`^${time}`) }).first().click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.locator("#name").fill(who);
    await page.locator("#email").fill(mail(who));
  }
  async function typeCode(page, code) {
    await page.getByRole("button", { name: "Have a gift card?" }).click();
    await page.locator("#gift").fill(code);
    await page.getByRole("button", { name: "Apply" }).click();
  }
  const confirm = async (page) => {
    await page.getByRole("button", { name: /Confirm booking|Send request|Request/ }).click();
    await page.waitForURL("**/b/**");
    await page.locator("dl").first().waitFor();
  };

  try {
    /* ---------- The owner puts them on sale ---------- */
    const pro = await business("pro", "starter");
    await pro.service("cut", "Cut", { allow_recurring: true });
    await pro.service("facial", "Facial", { price_minor: 8000, deposit_minor: 2000 });
    await pro.service("colour", "Colour", { price_minor: 3000, requires_approval: true });
    await sql`insert into payment_methods (business_id, kind, label, value) values (${pro.id}, 'link', 'Card payment', 'https://pay.example.com/corner')`;
    const ann = await visitor("ann");
    await ann.goto(pro.url);
    await ann.getByText("Facial").first().waitFor();
    check((await ann.getByTestId("gift-link").count()) === 0, "the booking page says nothing about gift cards at first");

    const owner = await signedIn(pro.owner);
    await owner.goto(`${BASE}/app`);
    await openMenu(owner, "Money");
    await owner.getByRole("link", { name: "Gift cards" }).first().click();
    await owner.waitForURL("**/app/gift-cards");
    const settings = owner.getByTestId("gift-settings");
    await settings.waitFor();
    const amounts = () => settings.locator("input[name=amount]").evaluateAll((els) => els.map((e) => e.value).filter(Boolean).join());
    check((await amounts()) === "50,100,200", `amounts are suggested from the prices (${await amounts()})`);
    await settings.getByLabel("Amount 4").fill("abc");
    await settings.getByLabel("How long can a card be used?").selectOption({ label: "1 year" });
    await settings.getByLabel(/Anything people should know/).fill("For all our services.");
    await owner.screenshot({ path: `${SHOTS}/start-desktop.png`, fullPage: true });
    await settings.getByRole("button", { name: "Start selling gift cards" }).click();
    check(await seen(settings.getByText("“abc” isn’t an amount. Enter a number, like 50.")), "a wrong amount is explained");
    check((await amounts()) === "50,100,200,abc" && (await settings.locator("#gift-note").inputValue()) === "For all our services.", "and nothing typed is lost");
    await settings.getByLabel("Amount 4").fill("25");
    await settings.getByRole("button", { name: "Start selling gift cards" }).click();
    check(await seen(owner.getByTestId("gift-on")), "they are on sale");
    check((await amounts()) === "25,50,100,200", "with the amounts in order");
    check((await owner.getByTestId("gift-no-methods").count()) === 0, "no hint about ways to pay, because there is one");

    /* ---------- Someone orders one ---------- */
    await ann.goto(pro.url);
    await ann.getByTestId("gift-link").click();
    await ann.waitForURL("**/buy/gift-card");
    const form = ann.getByTestId("gift-order");
    await form.waitFor();
    check(await seen(ann.getByText("works for 1 year")), "the page says how long a card works");
    check((await ann.getByTestId("gift-face").innerText()).includes("£25") && (await fits(ann)), "the first amount is on the card, and the page fits a phone");
    await form.getByText("Another amount").click();
    await form.locator("#other").fill("5");
    await form.locator("#buyerName").fill("Ann Baker");
    await form.locator("#buyerEmail").fill(mail("ann"));
    await form.locator("#recipientName").fill("Ben");
    await form.locator("#recipientEmail").fill(mail("ben"));
    await form.locator("#message").fill("Happy birthday! See www.example.com");
    const order = form.getByRole("button", { name: "Order the gift card" });
    await order.click();
    check(await seen(form.getByText("Please leave web addresses out of the names and the message.")), "a message can't carry a web address");
    await form.locator("#message").fill("Happy birthday! Love, Ann");
    await order.click();
    check(await seen(form.getByText("Please enter an amount from £25 to £2,000.")), "another amount has to be in the range");
    check((await form.locator("#recipientName").inputValue()) === "Ben" && (await form.locator("#other").inputValue()) === "5", "what was typed stays after an error");
    await form.getByText("£100", { exact: true }).click();
    await ann.waitForFunction(() => /£100/.test(document.querySelector('[data-testid="gift-face"]').innerText));
    await ann.screenshot({ path: `${SHOTS}/order-phone.png`, fullPage: true });
    await order.click();
    await ann.waitForURL("**/g/**");
    await ann.getByTestId("gift-ref").waitFor();
    check((await ann.getByTestId("gift-ref").innerText()) === "GIFT-1001", "the order has a number");
    const pay = ann.getByTestId("gift-pay");
    check((await pay.getByTestId("pay-method").count()) === 1 && (await pay.innerText()).includes("£100"), "and its page says how to pay");
    check((await ann.getByTestId("gift-code").count()) === 0, "but not the code");
    await ann.screenshot({ path: `${SHOTS}/pay-phone.png`, fullPage: true });
    const first = await pro.card(1001);
    check(first.status === "ordered" && first.balance_minor === 0 && first.months === 12, "the card has nothing on it yet");
    const orderMail = await got(mail("ann"), "Your gift card order: £100 at Corner Studio");
    check(orderMail?.text.includes("GIFT-1001") && !orderMail.text.includes("Happy birthday") && !/calbuz/i.test(orderMail.text.replaceAll(BASE, "")), "the buyer gets the details by email, without CalBuz's name");
    const toOwner = await got(pro.ownerMail, "Gift card ordered: £100 by Ann Baker");
    check(toOwner?.text.includes("GIFT-1001"), "the owner hears about it");

    // The card isn't money yet.
    const eve = await visitor("eve");
    await details(eve, pro, "cut", 1, "10:00", "Eve");
    check((await eve.getByRole("button", { name: "Have a gift card?" }).count()) === 0, "nobody is asked for a code while no card works");

    /* ---------- Paid? ---------- */
    await ann.locator("#paid-ref").fill("TX-77");
    await ann.getByRole("button", { name: "I’ve paid" }).click();
    check(await seen(ann.getByTestId("gift-waiting")), "the buyer says it's paid");
    check(await got(pro.ownerMail, "Payment to check: gift card GIFT-1001, £100"), "the owner is asked to check");
    await owner.goto(`${BASE}/app/gift-cards`);
    const row = owner.getByTestId("gift-order-row");
    await row.waitFor();
    check(/Says it’s paid/.test(await row.innerText()) && /TX-77/.test(await row.innerText()), "and sees the note");
    await owner.screenshot({ path: `${SHOTS}/orders-desktop.png`, fullPage: true });
    await row.getByRole("button", { name: "Not received" }).click();
    check(await seen(row.getByText("Not paid yet")), "the owner can say it didn't arrive");
    check(await got(mail("ann"), "Your payment for GIFT-1001 at Corner Studio"), "then the buyer hears that");
    await ann.reload();
    await ann.getByRole("button", { name: "I’ve paid" }).click();
    await ann.getByTestId("gift-waiting").waitFor();
    await owner.reload();
    await row.getByRole("button", { name: "Payment received" }).click();
    await row.waitFor({ state: "detached" });
    const cards = owner.getByTestId("gift-row");
    await cards.first().waitFor();
    const live = await pro.card(1001);
    check(live.status === "active" && live.balance_minor === 10000 && live.ends_on && (await added(live.id)) === 10000, "with the money there, the card works");
    check(/£100 still to be used on 1 card/.test(await owner.getByTestId("gift-open").innerText()), "the owner sees what is still to be used");
    const present = await got(mail("ben"), "A gift card for you from Ann Baker: £100 at Corner Studio");
    check(present?.text.includes(live.code) && present.text.includes("Happy birthday! Love, Ann") && !/calbuz/i.test(present.text.replaceAll(BASE, "")), "the card is emailed to whoever it's for");
    const ready = await got(mail("ann"), "Your gift card is ready: £100 at Corner Studio");
    check(ready && !ready.text.includes(live.code), "and the buyer hears that, without the code");

    /* ---------- The card, and a visit paid with it ---------- */
    const ben = await visitor("ben");
    const page = `${BASE}/g/${live.token}`;
    check(present.text.includes(page), "the email links to the card");
    await ben.goto(page);
    await ben.getByTestId("gift-code").waitFor();
    check((await ben.getByTestId("gift-code").innerText()) === live.code && (await ben.getByTestId("gift-message").innerText()).includes("Happy birthday! Love, Ann"), "the card's page has the code and the words");
    check((await ben.getByRole("heading", { level: 1 }).innerText()) === "A gift from Ann Baker" && (await fits(ben)), "and who it's from");
    await ben.screenshot({ path: `${SHOTS}/card-phone.png`, fullPage: true });
    await ben.getByRole("link", { name: "Book a visit" }).click();
    await ben.waitForURL(pro.url);
    await ben.getByRole("link", { name: /Cut/ }).first().click();
    await ben.waitForURL("**/cut");
    await pickDay(ben, 1);
    await ben.getByTestId("times").getByRole("button", { name: /^10:00/ }).first().click();
    await ben.getByRole("button", { name: "Continue" }).click();
    check(await seen(ben.getByText("The card pays £50. £50 stays on it.")), "the code is filled in and checked by itself");
    check((await ben.getByTestId("price-left").innerText()) === "Nothing" && (await ben.locator("#gift").inputValue()) === live.code, "nothing is left to pay");
    await ben.locator("#name").fill("Ben");
    await ben.locator("#email").fill(mail("ben"));
    await ben.screenshot({ path: `${SHOTS}/booking-phone.png`, fullPage: true });
    await confirm(ben);
    check((await ben.getByTestId("booking-gift").innerText()) === "−£50" && (await ben.getByTestId("booking-payment").innerText()) === "Paid", "the booking says it's paid by gift card");
    const cut = await pro.last();
    check(cut.gift_minor === 5000 && cut.amount_paid_minor === 5000 && cut.payment_status === "paid", "and is saved that way");
    check((await pro.card(1001)).balance_minor === 5000 && (await added(live.id)) === 5000, "half of the card is left");
    const paidMail = await got(mail("ben"), "Confirmed: Cut");
    check(/Paid by gift card: £50/.test(paidMail?.text ?? "") && !/To pay|Pay at visit/.test(paidMail.text), "the confirmation says so too");
    await ben.goto(page);
    check((await ben.getByTestId("gift-face").innerText()).includes("left of £100") && !(await ben.locator("main").innerText()).includes("Cut"), "the card shows what's left, not what it paid for");
    await ben.goto(`${pro.url}/cut`);
    await pickDay(ben, 2);
    await ben.getByTestId("times").getByRole("button", { name: /^10:00/ }).first().click();
    await ben.getByRole("button", { name: "Continue" }).click();
    check(await seen(ben.getByRole("button", { name: "Have a gift card?" })), "the code isn't filled in again after a booking");

    /* ---------- A deposit, and a card that pays a part ---------- */
    await details(ben, pro, "facial", 1, "1:00", "Ben");
    await typeCode(ben, "abcd efgh jkmn");
    check(await seen(ben.getByText("We don’t know this gift card code. Please check it.")), "a wrong code is explained");
    await ben.locator("#gift").fill(` ${live.code.toLowerCase().replaceAll("-", " ")} `);
    await ben.locator("#gift").press("Enter");
    check(await seen(ben.getByText("The card pays £50.")), "small letters and spaces are fine, and Enter checks the code");
    check((await ben.getByTestId("price-left").innerText()) === "£30" && (await ben.getByText(/deposit/).count()) === 0, "the deposit is covered and the rest is shown");
    await confirm(ben);
    check(/Deposit paid\s+£30 left to pay/.test(await ben.getByTestId("booking-payment").innerText()), "the booking says what's left");
    const facial = await pro.last();
    check(facial.payment_status === "deposit_paid" && facial.gift_minor === 5000, "the card counts as the deposit");
    await ben.screenshot({ path: `${SHOTS}/part-phone.png`, fullPage: true });
    const partPage = ben.url();
    await ben.goto(page);
    check(await seen(ben.getByText("There’s nothing left on this card. Enjoy your visits!")), "an empty card says so");

    /* ---------- Cancelled: the money goes back ---------- */
    await ben.goto(partPage);
    await ben.getByTestId("cancel-booking").click();
    check(await seen(ben.getByText("£50 goes back on the gift card.")), "before cancelling, the client is told where the money goes");
    await ben.getByRole("button", { name: "Yes, cancel" }).click();
    check(await seen(ben.getByTestId("gift-back")), "and after");
    check((await ben.getByTestId("booking-payment").count()) === 0 && (await ben.getByTestId("gift-back").innerText()).includes("You can use it for another time."), "a cancelled booking has nothing to pay");
    check((await pro.card(1001)).balance_minor === 5000 && (await added(live.id)) === 5000, "the card has its money again");
    check((await got(mail("ben"), "Cancelled: Facial"))?.text.includes("Back on the gift card: £50"), "the client's email says so");
    const ownerCancel = await until(() => mails(pro.ownerMail).filter((m) => m.subject?.startsWith("Cancelled: Facial")).at(-1));
    check(ownerCancel?.text.includes("Back on the gift card: £50") && !ownerCancel.text.includes("They had paid"), "and so does the owner's");

    /* ---------- Requests: declined, and never answered ---------- */
    await details(ben, pro, "colour", 1, "2:00", "Ben");
    await typeCode(ben, live.code);
    check(await seen(ben.getByText("If they can’t take your booking, the money goes back on the card.")), "with a request, the page says what happens after a no");
    await confirm(ben);
    const request = await pro.last();
    check(request.status === "pending_approval" && request.gift_minor === 3000 && (await pro.card(1001)).balance_minor === 2000, "the card pays with the request");
    await owner.goto(`${BASE}/app?date=${request.start_at.toISOString().slice(0, 10)}`);
    const agenda = (name) => owner.locator("li.card").filter({ hasText: name });
    await agenda("Colour").getByRole("button", { name: "Decline" }).click();
    check(await until(async () => (await pro.card(1001)).balance_minor === 5000), "a declined request gives the money back");
    check((await got(mail("ben"), "Cancelled: Colour"))?.text.includes("You can use the gift card again for another time."), "and the client hears it");

    await details(ben, pro, "colour", 2, "2:00", "Ben");
    await typeCode(ben, live.code);
    await ben.getByText("The card pays £30.").waitFor();
    await confirm(ben);
    const unanswered = await pro.last();
    await cron(new Date(unanswered.end_at.getTime() - 3600_000));
    check((await pro.card(1001)).balance_minor === 2000, "a request that waits for an answer keeps the money");
    const ran = await cron(new Date(unanswered.end_at.getTime() + 3600_000));
    check(ran.giftCards?.returned === 1 && (await pro.card(1001)).balance_minor === 5000 && (await pro.last()).gift_minor === 0, "one nobody answered in time gives it back");
    check((await got(mail("ben"), "Not booked: Colour"))?.text.includes("Back on the gift card: £30"), "and the client hears that too");
    await sql`update bookings set status = 'cancelled', cancelled_at = now() where id = ${unanswered.id}`;

    /* ---------- Several visits ---------- */
    await details(ben, pro, "cut", 3, "9:00", "Ben");
    await ben.locator("select[name=count]").selectOption("3");
    await typeCode(ben, live.code);
    check(await seen(ben.getByTestId("price-left").getByText("£100")), "a card pays the first of three weekly visits");
    await confirm(ben);
    const three = await sql`select payment_status, gift_minor from bookings where business_id = ${pro.id} order by code desc limit 3`;
    check(three.map((b) => `${b.payment_status} ${b.gift_minor}`).join() === "pay_at_visit 0,pay_at_visit 0,paid 5000", `visit by visit (${three.map((b) => b.payment_status)})`);

    /* ---------- The owner's side of a card ---------- */
    await owner.goto(`${BASE}/app/gift-cards`);
    const card = owner.getByTestId("gift-row").filter({ hasText: "GIFT-1001" });
    check(/Used up/.test(await card.innerText()), "an empty card is marked");
    await card.locator("summary").click();
    const history = await card.getByTestId("gift-history").innerText();
    check(/Put on the card/.test(history) && /Facial, Ben, #\d+/.test(history) && /Back from Facial, Ben, #\d+/.test(history), "its history says what paid for what");
    await card.getByPlaceholder("£").fill("20");
    await card.getByRole("button", { name: "Save" }).first().click();
    check(await seen(card.getByText("There’s only £0 on this card.")), "no more can come off than there is");
    await card.getByText("Add", { exact: true }).click();
    await card.getByPlaceholder("£").fill("50");
    await card.getByPlaceholder("Note to yourself").fill("Sorry about the wait");
    await card.getByRole("button", { name: "Save" }).first().click();
    check(await seen(card.getByText("Saved. There’s £50 on the card now.")), "the owner can add money");
    check(await seen(card.getByText("Changed by you: Sorry about the wait")), "with a reason only they see");
    await owner.screenshot({ path: `${SHOTS}/card-desktop.png`, fullPage: true });

    /* ---------- Two people, one code, the same moment ---------- */
    const [cy, dee] = [await visitor("cy"), await visitor("dee")];
    for (const [p, who, n] of [[cy, "Cy", 5], [dee, "Dee", 6]]) {
      await details(p, pro, "cut", n, "11:00", who);
      await typeCode(p, live.code);
      await p.getByText("The card pays £50.").waitFor();
    }
    await Promise.all([cy, dee].map((p) => p.getByRole("button", { name: "Confirm booking" }).click()));
    const lost = (p) => p.getByText(/There’s nothing left on this gift card\.|There’s less on this gift card/).first();
    const ends = await Promise.all([cy, dee].map((p) => Promise.race([p.waitForURL("**/b/**").then(() => "booked"), lost(p).waitFor().then(() => "told")]).catch(() => "nothing")));
    check(ends.sort().join() === "booked,told", `a code pays once when two use it at the same time (${ends})`);
    check((await pro.card(1001)).balance_minor === 0 && (await added(live.id)) === 0, "and the card never goes below nothing");
    const [{ n: both }] = await sql`select count(*)::int as n from bookings b join clients c on c.id = b.client_id where b.business_id = ${pro.id} and c.email in (${mail("cy")}, ${mail("dee")})`;
    check(both === 1, "the other booking isn't made without the money");

    /* ---------- Cards made by the owner, and the desk ---------- */
    const make = owner.getByTestId("gift-make-open");
    await owner.goto(`${BASE}/app/gift-cards`);
    await make.locator("summary").click();
    await make.getByLabel("Amount in £").fill("75");
    await make.getByLabel(/^For/).fill("Cleo");
    await make.getByRole("button", { name: "Make the card" }).click();
    check(await seen(make.getByText(/^Made\. Its code is/)), "the owner can make a card");
    const made = await pro.card(1002);
    check(made.balance_minor === 7500 && made.recipient_name === "Cleo" && !made.sent_at && (await make.getByLabel("Amount in £").inputValue()) === "", "it works right away, and the form is empty again");
    await make.getByLabel("Amount in £").fill("10");
    await make.getByLabel(/^Their email/).fill(mail("fay"));
    await make.getByRole("button", { name: "Make the card" }).click();
    check((await got(mail("fay"), "A gift card for you: £10 at Corner Studio"))?.text.includes((await pro.card(1003)).code), "one with an email address is sent");

    const find = async (q) => {
      await owner.goto(`${BASE}/app/gift-cards?q=${encodeURIComponent(q)}`);
      await owner.getByRole("search").waitFor();
      return (await owner.getByTestId("gift-row").allInnerTexts()).map((t) => t.match(/GIFT-\d+/)[0]).join();
    };
    check((await find(made.code.toLowerCase())) === "GIFT-1002" && (await find("gift-1003")) === "GIFT-1003" && (await find("ann")) === "GIFT-1001" && (await find("nobody")) === "", "cards are found by code, number and name");

    const cutDay = three.length && (await sql`select start_at, id from bookings where business_id = ${pro.id} and payment_status = 'pay_at_visit' and status = 'confirmed' order by start_at limit 1`)[0];
    await owner.goto(`${BASE}/app?date=${cutDay.start_at.toISOString().slice(0, 10)}`);
    const visit = agenda("Ben");
    await visit.getByRole("button", { name: "Use a gift card" }).click();
    await visit.getByLabel("Gift card code").fill(live.code);
    await visit.getByRole("button", { name: "Use it" }).click();
    check(await seen(visit.getByText("There’s nothing left on this gift card.")), "at the desk, an empty card is refused");
    await visit.getByLabel("Gift card code").fill(made.code);
    await visit.getByRole("button", { name: "Use it" }).click();
    check(await seen(visit.getByTestId("gift-badge").getByText("Gift card £50")), "a client can pay at the desk with a card");
    check((await sql`select payment_status from bookings where id = ${cutDay.id}`)[0].payment_status === "paid" && (await pro.card(1002)).balance_minor === 2500, "and the visit is paid");
    await owner.screenshot({ path: `${SHOTS}/desk-desktop.png` });
    await visit.getByRole("button", { name: "Take gift card off" }).click();
    await visit.getByTestId("gift-badge").waitFor({ state: "detached" });
    const back = (await sql`select payment_status, amount_paid_minor from bookings where id = ${cutDay.id}`)[0];
    check(back.payment_status === "pay_at_visit" && back.amount_paid_minor === 0 && (await pro.card(1002)).balance_minor === 7500, "taking it off puts everything back");

    /* ---------- End dates, and a stop ---------- */
    await find("gift-1002");
    const cleo = owner.getByTestId("gift-row").first();
    await cleo.locator("summary").click();
    const end = cleo.locator("input[name=endsOn]");
    await end.fill(day(10));
    await cleo.getByRole("button", { name: "Save" }).last().click();
    check(await seen(cleo.getByText(/^Works until|It can be used until/)), "the owner can set a last day");
    check((await until(async () => (await pro.card(1002)).ends_on !== null)) === true, "and it's saved");
    await sql`update gift_cards set ends_on = ${day(-1)} where id = ${made.id}`;
    const fay = await visitor("fay");
    await fay.goto(`${BASE}/g/${made.token}`);
    check(await seen(fay.getByText(/It could be used until/)) && (await fay.getByTestId("gift-code").count()) === 0, "after its last day a card says so, and hides the code");
    await details(fay, pro, "cut", 8, "10:00", "Fay");
    await typeCode(fay, made.code);
    check(await seen(fay.getByText(/^This gift card could be used until/)), "and can't pay");
    await owner.reload();
    check(/Ended/.test(await cleo.innerText()), "the owner sees it has ended");
    await sql`update gift_cards set ends_on = null where id = ${made.id}`;
    await owner.reload();
    await cleo.locator("summary").click();
    await cleo.getByRole("button", { name: "Stop this card" }).click();
    check(await seen(cleo.getByText("Stopped")), "the owner can stop a card");
    await fay.goto(`${BASE}/g/${made.token}`);
    check(await seen(fay.getByText(/It can’t be used any more/)), "its page says so");

    /* ---------- Orders that go nowhere ---------- */
    const kim = await visitor("kim");
    const buy = async (p, b, who, recipient) => {
      await p.goto(`${b.url}/buy/gift-card`);
      await p.locator("#buyerName").fill(who);
      await p.locator("#buyerEmail").fill(mail(who));
      if (recipient) await p.locator("#recipientEmail").fill(mail(recipient));
      await p.getByRole("button", { name: "Order the gift card" }).click();
    };
    for (let i = 0; i < 3; i++) {
      await buy(kim, pro, "Kim");
      await kim.waitForURL("**/g/**");
    }
    const kimPage = kim.url();
    await buy(kim, pro, "Kim");
    check(await seen(kim.getByText(/a few orders here that aren’t paid yet/)), "one address can leave three orders unpaid, not four");
    await owner.goto(`${BASE}/app/gift-cards`);
    await owner.getByTestId("gift-order-row").first().getByRole("button", { name: "Remove" }).click();
    check(await until(async () => (await owner.getByTestId("gift-order-row").count()) === 2), "the owner can remove an order");
    await kim.goto(kimPage);
    check(await seen(kim.getByText("This order was closed because it wasn’t paid.")), "its page says it's closed");
    const later = await cron(new Date(Date.now() + 31 * 86400000));
    const kims = await sql`select status, buyer_name, buyer_email, visitor from gift_cards where business_id = ${pro.id} and number > 1003`;
    check(later.giftCards?.ended >= 2 && kims.length === 3 && kims.every((k) => k.status === "void" && !k.buyer_name && !k.buyer_email && !k.visitor), "orders nobody paid for end after 30 days, with the buyer's details");

    /* ---------- A new page can't email strangers ---------- */
    const fresh = await business("fresh", "starter", { known: false, gift_cards: sql.json({ selling: true, amounts: [2000], other: false, months: null, note: null }) });
    await fresh.service("cut", "Cut");
    const freshOwner = await signedIn(fresh.owner, devices["iPhone 13"]);
    await freshOwner.goto(`${BASE}/app/gift-cards`);
    check(await seen(freshOwner.getByTestId("gift-no-methods")), "an owner without ways to pay is told to add them");
    check(await fits(freshOwner), "the owner's page fits a phone");
    await freshOwner.screenshot({ path: `${SHOTS}/fresh-phone.png`, fullPage: true });
    const lou = await visitor("lou");
    await lou.goto(`${fresh.url}/buy/gift-card`);
    await lou.getByTestId("gift-order").waitFor();
    check((await lou.getByText("Another amount").count()) === 0, "without other amounts there's only the list");
    await buy(lou, fresh, "Lou", "max");
    await lou.waitForURL("**/g/**");
    check((await lou.getByTestId("gift-pay").innerText()).includes("Corner Studio will send you the payment details."), "without ways to pay, the page says who will");
    await freshOwner.reload();
    await freshOwner.getByRole("button", { name: "Payment received" }).click();
    const passOn = await got(mail("lou"), "Your gift card is ready: £20 at Corner Studio");
    check(passOn?.text.includes("send its link to whoever it’s for") && !mails(mail("max")).length, "a new page's cards go to the buyer to pass on");
    const makeFresh = freshOwner.getByTestId("gift-make-open");
    await makeFresh.locator("summary").click();
    await makeFresh.getByLabel("Amount in £").fill("10");
    await makeFresh.getByLabel(/^Their email/).fill(mail("max"));
    await makeFresh.getByRole("button", { name: "Make the card" }).click();
    check(await seen(makeFresh.getByText(/^You can email cards once your page is a day old/)), "and it can't email cards by hand yet");
    check((await makeFresh.getByLabel("Amount in £").inputValue()) === "10", "what was typed stays");

    /* ---------- Reports ---------- */
    await sql`update bookings set start_at = now() - interval '2 hours', end_at = now() - interval '1 hour' where id = ${cut.id}`;
    await owner.goto(`${BASE}/app/analytics?range=90`);
    check(await seen(owner.getByTestId("collected-gift").getByText("£50 of it by gift card")), "analytics says how much came from gift cards");
    const csv = await (await owner.request.get(`${BASE}/app/bookings/export?view=all`)).text();
    check(csv.split("\r\n")[0].split(",").includes("Gift card") && csv.includes("£50"), "the bookings file has a column for them");
    const file = await (await owner.request.get(`${BASE}/app/settings/export`)).text();
    const all = JSON.parse(file).giftCards;
    check(all.some((g) => g.reference === "GIFT-1001" && g.changes.length > 5) && !file.includes(live.code) && !file.includes(live.token), "the data export has the cards, without codes and links");

    /* ---------- No longer sold, and no longer on Pro ---------- */
    await owner.goto(`${BASE}/app/gift-cards`);
    await owner.getByRole("button", { name: "Stop selling gift cards" }).click();
    check(await seen(owner.getByTestId("gift-off")), "the owner can stop selling");
    await ann.goto(pro.url);
    await ann.getByText("Facial").first().waitFor();
    check((await ann.getByTestId("gift-link").count()) === 0, "then the booking page doesn't offer them");
    await ann.goto(`${pro.url}/buy/gift-card`);
    await ann.waitForLoadState("networkidle");
    check((await ann.getByTestId("gift-order").count()) === 0, "and nobody can order one");
    await sql`update gift_cards set balance_minor = 2000 where id = ${live.id}`;
    await sql`insert into gift_card_entries (card_id, kind, amount_minor) values (${live.id}, 'changed', 2000)`;
    await sql`update businesses set plan = 'free', gift_cards = gift_cards || '{"selling": true}' where id = ${pro.id}`;
    await owner.goto(`${BASE}/app/gift-cards`);
    check((await seen(owner.getByText("The cards you’ve already sold keep working"))) && (await owner.getByTestId("gift-row").count()) === 3 && (await owner.getByTestId("gift-make-open").count()) === 0, "on Free the owner keeps the cards, without selling more");
    await owner.screenshot({ path: `${SHOTS}/free-desktop.png`, fullPage: true });
    await ann.goto(`${pro.url}/buy/gift-card`);
    await ann.waitForLoadState("networkidle");
    check((await ann.getByTestId("gift-order").count()) === 0, "nobody can order one on Free");
    await details(fay, pro, "cut", 9, "10:00", "Fay");
    await typeCode(fay, live.code);
    check(await seen(fay.getByText("The card pays £20.")), "a card that was sold still pays");
    await confirm(fay);
    check((await fay.getByTestId("booking-payment").innerText()) === "£30 left to pay" && (await fay.getByTestId("booking-gift").innerText()) === "−£20", "and the client sees what's left");
    check(/Left to pay: £30/.test((await got(mail("fay"), "Confirmed: Cut"))?.text ?? ""), "in the email too");
    const none = await business("none", "free");
    const noneOwner = await signedIn(none.owner);
    await noneOwner.goto(`${BASE}/app/gift-cards`);
    check((await seen(noneOwner.getByText(/Available on Pro/))) && (await noneOwner.getByTestId("gift-settings").count()) === 0, "without cards, Free shows that they come with Pro");

    /* ---------- Codes stay private ---------- */
    const codes = (await sql`select code from gift_cards where business_id in (${pro.id}, ${fresh.id})`).flatMap(({ code }) => [code, code.replaceAll("-", "")]);
    const leaked = asked.filter((u) => codes.some((c) => decodeURIComponent(u).toUpperCase().includes(c)));
    // The owner's search is the one exception, and only inside their own account.
    check(leaked.every((u) => u.includes("/app/gift-cards?q=")), `no code is ever in an address (${leaked.length} of ${asked.length} requests, all from the owner's search)`);
    check(asked.every((u) => u.startsWith(BASE) || u.startsWith("data:") || u.startsWith("blob:")), "and no page asked another site for anything");
  } catch (e) {
    errors.push(e.stack || String(e));
    for (const [i, ctx] of browser.contexts().entries()) for (const page of ctx.pages()) await page.screenshot({ path: `${SHOTS}/failed-${i}.png`, fullPage: true }).catch(() => {});
  }
  await browser.close();
  await sql.end();
  console.log(errors.length ? `\n${errors.length} PROBLEM(S):\n- ${errors.join("\n- ")}` : "\nALL GOOD");
  process.exit(errors.length ? 1 : 0);
})();
