/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for tax on prices and for invoices, against a running server on a LOCAL database. Emails are read
 * from its log.
 *
 *   npm run build
 *   CRON_SECRET=e2e-cron CALBUZ_TEST_CLOCK=1 npm start > /tmp/server.log 2>&1
 *   SERVER_LOG=/tmp/server.log CRON_SECRET=e2e-cron BASE_URL=http://localhost:3000 npm run test:e2e:invoices
 *
 * Screenshots go to ./e2e-shots/invoices (or $SHOTS_DIR/invoices).
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;
const pickDay = require("./pick-day.cjs");

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SERVER_LOG = process.env.SERVER_LOG;
const CRON = process.env.CRON_SECRET;
const SHOTS = `${process.env.SHOTS_DIR || "e2e-shots"}/invoices`;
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

  /** Open 9 to 17 every day. `known`: old enough, with a visit behind it, to email people who never wrote to it. */
  async function business(name, plan, { known = true, ...more } = {}) {
    const [user] = await sql`insert into users (email, name, tour_done_at) values (${mail(`owner-${name}`)}, 'Owner Bill', now()) returning id`;
    const row = {
      plan, owner_id: user.id, slug: `e2e-bill-${name}-${stamp}`, name: "Corner Studio", timezone: "UTC", country: "GB", currency: "GBP", contact_mode: "email",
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
    const invoices = () => sql`select * from invoices where business_id = ${b.id} order by created_at, label`;
    const next = async () => (await sql`select next from invoice_numbers where business_id = ${b.id}`)[0]?.next;
    /** A booking, put in directly. */
    const booked = async (serviceId, who, over = {}) => {
      const [c] = await sql`insert into clients (business_id, name, email) values (${b.id}, ${who}, ${mail(who)}) returning id`;
      const row = {
        business_id: b.id, service_id: serviceId, client_id: c.id, manage_token: token(), status: "confirmed", source: "online",
        start_at: new Date(Date.now() - 3 * 86400000), end_at: new Date(Date.now() - 3 * 86400000 + 3600000), total_minor: 5000,
        code: ((await last())?.code ?? 1000) + 1, confirmation_email_at: new Date(), owner_notified_at: new Date(), ...over,
      };
      return (await sql`insert into bookings ${sql(row)} returning *`)[0];
    };
    if (known) await booked(await service("old", "Old visit", { active: false, price_minor: 0 }), `Old ${name}`, { total_minor: 0 });
    return { id: b.id, slug: row.slug, url: `${BASE}/${row.slug}`, owner: user.id, ownerMail: mail(`owner-${name}`), service, last, invoices, next, booked };
  }

  const browser = await chromium.launch();
  const watch = (page, who) => {
    page.setDefaultTimeout(12000);
    page.on("dialog", (d) => d.accept());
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
  const cron = async () => {
    const r = await fetch(`${BASE}/api/cron/reminders`, { headers: { authorization: `Bearer ${CRON}` } });
    if (!r.ok) errors.push(`the daily job answered ${r.status}`);
    return r.json();
  };
  const fits = async (page) => (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0;
  const text = async (l) => {
    await l.first().waitFor();
    return (await l.first().innerText()).replace(/\s+/g, " ").trim();
  };

  /** To the last step of a booking: day n (counting free days), the given time. */
  async function details(page, b, service, n, time, who) {
    await page.goto(`${b.url}/${service}`);
    await pickDay(page, n);
    await page.getByTestId("times").getByRole("button", { name: new RegExp(`^${time}`) }).first().click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.locator("#name").fill(who);
    await page.locator("#email").fill(mail(who));
  }
  const confirm = async (page) => {
    await page.getByRole("button", { name: /Confirm booking|Request/ }).click();
    await page.waitForURL("**/b/**");
    await page.locator("dl").first().waitFor();
  };
  /** The booking's card in the owner's agenda. */
  async function cardOf(owner, booking, name) {
    await owner.goto(`${BASE}/app?date=${booking.start_at.toISOString().slice(0, 10)}`);
    const card = owner.locator("li.card").filter({ hasText: `#${booking.code}` }).filter({ hasText: name });
    await card.waitFor();
    return card;
  }

  try {
    /* ---------- Tax on top of the prices ---------- */
    const pro = await business("pro", "starter", { address: "12 High Street, London" });
    const massage = await pro.service("massage", "Massage", {
      allow_recurring: true, extras: sql.json([{ id: "stones", name: "Hot stones", note: null, priceMinor: 1000, minutes: 0, max: 3 }]),
    });
    const course = await pro.service("course", "Safety course", { price_minor: 3000 });
    await sql`insert into payment_methods (business_id, kind, label, value) values (${pro.id}, 'link', 'Card payment', 'https://pay.example.com/corner')`;
    const ann = await visitor("ann");
    const listed = async (name) => {
      await ann.goto(pro.url);
      return text(ann.getByRole("link", { name: new RegExp(name) }));
    };
    check(!(await listed("Massage")).includes("VAT"), "prices say nothing about tax at first");

    const owner = await signedIn(pro.owner);
    await owner.goto(`${BASE}/app/invoices`);
    await owner.getByRole("link", { name: "Set up invoices" }).click();
    await owner.waitForURL("**/app/settings/invoices");
    const tax = owner.getByTestId("tax-form");
    await tax.waitFor();
    check((await tax.locator("input[name=taxName]").isVisible()) === false, "a rate is asked for only when there's tax");
    await tax.getByText("It comes on top").click();
    check((await tax.locator("input[name=taxName]").inputValue()) === "VAT" && (await tax.locator("input[name=taxRate]").inputValue()) === "", "the name is suggested, never the rate");
    await tax.locator("input[name=taxRate]").fill("abc");
    await tax.getByRole("button", { name: "Save" }).click();
    check(await seen(tax.getByText("“abc” isn’t a rate. Enter a number, like 20 or 8.875.")), "a wrong rate is explained");
    check((await tax.locator("input[name=taxRate]").inputValue()) === "abc", "and nothing typed is lost");
    await tax.locator("input[name=taxRate]").fill("20");
    check((await text(tax.getByTestId("tax-example"))) === "Massage at £50: your client pays £60, including £10 VAT (20%).", "an example shows what it means while typing");
    await owner.screenshot({ path: `${SHOTS}/settings-desktop.png`, fullPage: true });
    await tax.getByRole("button", { name: "Save" }).click();
    check(await seen(tax.getByText(/^Saved\. New bookings use this from now on/)), "the tax is saved");
    check((await listed("Massage")).includes("£50 + VAT"), "the booking page says that VAT comes on top");

    await owner.goto(`${BASE}/app/services/${course}`);
    await owner.getByLabel("No VAT on this service").check();
    await owner.getByRole("button", { name: /^Save/ }).first().click();
    check(await until(async () => (await sql`select tax_free from services where business_id = ${pro.id} and slug = 'course'`)[0].tax_free), "a service can be without tax");
    check(/£30(?! \+)/.test(await listed("Safety course")), "and its price says so");

    await ann.goto(`${pro.url}/massage?x=stones:2`);
    await pickDay(ann, 1);
    await ann.getByTestId("times").getByRole("button", { name: /^10:00/ }).first().click();
    await ann.getByRole("button", { name: "Continue" }).click();
    const priced = await text(ann.getByTestId("price-lines"));
    check(/VAT \(20%\) £14$/.test(priced) && (await text(ann.getByTestId("price-total"))) === "£84", `the form adds the tax up before booking (${priced})`);
    await ann.locator("#name").fill("Ann Baker");
    await ann.locator("#email").fill(mail("ann"));
    await ann.screenshot({ path: `${SHOTS}/form-phone.png`, fullPage: true });
    await confirm(ann);
    const first = await pro.last();
    check(first.total_minor === 8400 && first.tax_minor === 1400 && first.tax.included === false, `the booking keeps its tax (${first.total_minor}, ${first.tax_minor})`);
    check((await text(ann.getByTestId("booking-total"))) === "£84 including £14 VAT (20%)", "its page says what's in the total");
    check(/Total: £84, including £14 VAT \(20%\)/.test((await got(mail("ann"), "Confirmed: Massage"))?.text ?? ""), "and so does the email");
    check((await ann.getByTestId("invoice-card").count()) === 0, "nobody is offered an invoice before the owner set them up");
    const annPage = ann.url();

    /* ---------- Setting invoices up ---------- */
    let card = await cardOf(owner, first, "Ann Baker");
    check((await card.getByRole("button", { name: "Invoice" }).count()) === 0, "and the owner has no button for them");
    await owner.goto(`${BASE}/app/settings/invoices`);
    const setup = owner.getByTestId("invoices-form");
    await setup.waitFor();
    check((await setup.getByLabel("Name on the invoice").inputValue()) === "Corner Studio" && (await setup.getByLabel("Address and contact details").inputValue()) === "12 High Street, London", "name and address are filled in");
    check((await setup.locator("#inv-next").inputValue()) === "INV-1001", "and a first number is suggested");
    await setup.getByLabel("Name on the invoice").fill("Corner Studio Ltd");
    await setup.getByLabel("Address and contact details").fill("12 High Street\nLondon E1 6AN\nhello@corner.example");
    await setup.getByLabel(/^Tax number/).fill("GB 123 4567 89");
    await setup.locator("#inv-next").fill("ABC");
    await setup.getByLabel("When should clients pay?").selectOption({ label: "Within 14 days" });
    await setup.getByLabel(/^A line at the end/).fill("Please verify your account to pay");
    await setup.getByLabel(/Tax invoice/).check();
    const start = setup.getByRole("button", { name: "Set up invoices" });
    await start.click();
    check(await seen(setup.getByText("The number of your next invoice has to end in digits, like INV-1001.")), "a number that can't be counted up from is explained");
    await setup.locator("#inv-next").fill("2027-0099");
    await start.click();
    check((await seen(setup.getByText(/^Please leave out prompts to verify an account/))) && (await pro.next()) === undefined, "a line that looks like a trick is refused");
    check((await setup.getByLabel(/^Tax number/).inputValue()) === "GB 123 4567 89", "what was typed stays");
    await setup.getByLabel(/^A line at the end/).fill("Thank you for your visit!");
    await start.click();
    check(await seen(setup.getByText(/^Your invoices are set up/)), "invoices are set up");
    check((await pro.next()) === "2027-0099", "with the owner's own numbers");
    await owner.screenshot({ path: `${SHOTS}/setup-desktop.png`, fullPage: true });
    await owner.goto(`${BASE}/app/invoices`);
    check(await seen(owner.getByText("No invoices yet")), "the list says how to make the first one");

    /* ---------- The owner makes one, and emails it ---------- */
    card = await cardOf(owner, first, "Ann Baker");
    await card.getByRole("button", { name: "Invoice" }).click();
    const make = card.getByTestId("invoice-make");
    check((await make.getByLabel("Who is it for?").inputValue()) === "Ann Baker" && (await make.getByLabel(/^A line at the end/).inputValue()) === "Thank you for your visit!", "the form is filled in from the booking and the settings");
    await make.getByLabel("Who is it for?").fill("Baker & Daughters");
    await make.getByLabel(/^Their address/).fill("1 Mill Lane\nLeeds");
    await owner.screenshot({ path: `${SHOTS}/make-desktop.png`, fullPage: true });
    await make.getByRole("button", { name: "Make the invoice" }).click();
    check(await seen(card.getByText(`2027-0099 is ready, and on its way to ${mail("ann")}.`)), "the invoice is made and emailed");
    check((await text(card.getByTestId("invoice-badge"))) === "2027-0099" && (await card.getByRole("button", { name: "Invoice" }).count()) === 0, "its number is on the booking, and there's no second one to make");
    const [one] = await pro.invoices();
    check(one.total_minor === 8400 && one.tax_minor === 1400 && one.seller.name === "Corner Studio Ltd" && one.buyer.name === "Baker & Daughters" && one.lines.length === 2 && one.due_on, "it's saved with everything on it");
    check((await pro.next()) === "2027-0100", "the next number is one higher");
    const link = `${BASE}/i/${one.token}`;
    const sent = await got(mail("ann"), "Invoice 2027-0099 from Corner Studio");
    check(sent?.text.includes(link) && /To pay: £84/.test(sent.text) && !sent.text.includes("/b/"), "the email has the sum and the invoice's link, not the booking's");
    check(!/calbuz/i.test(sent.text.replaceAll(BASE, "")) && !sent.text.includes("Mill Lane") && !sent.text.includes("Thank you for your visit"), "without CalBuz's name or what people typed");

    /* ---------- The invoice itself ---------- */
    const clerk = await visitor("clerk");
    await clerk.goto(link);
    const sheet = clerk.getByTestId("invoice");
    const paper = await text(sheet);
    check((await sheet.getByRole("heading", { level: 1 }).innerText()) === "Tax invoice" && (await sheet.getByTestId("invoice-number").innerText()) === "2027-0099", "it's called a tax invoice, as the owner wants");
    check(/Corner Studio Ltd 12 High Street London E1 6AN hello@corner\.example Tax number: GB 123 4567 89/.test(paper) && /Bill to Baker & Daughters 1 Mill Lane Leeds/.test(paper), "it says who it's from and for");
    check(/Massage .* 1 £50\.00 Hot stones £10\.00 each 2 £20\.00/.test(paper), "what was booked, with quantities");
    check((await text(sheet.getByTestId("invoice-sums"))) === "Without VAT £70.00 VAT 20% £14.00 Total £84.00 Left to pay £84.00", `and what it comes to (${await text(sheet.getByTestId("invoice-sums"))})`);
    check((await seen(sheet.getByTestId("invoice-due"))) && paper.includes("Thank you for your visit!"), "with a last day to pay and the owner's line");
    check((await text(clerk.getByTestId("invoice-pay"))).includes("Pay Corner Studio £84") && (await clerk.getByTestId("pay-method").count()) === 1, "and how to pay");
    check(!(await clerk.content()).includes(first.manage_token) && (await clerk.locator('meta[name=robots]').getAttribute("content")).includes("noindex"), "nothing on it leads to the booking, and search engines stay out");
    check((await clerk.title()).startsWith("Tax invoice 2027-0099") && (await fits(clerk)), "its title makes a good file name, and it fits a phone");
    await clerk.screenshot({ path: `${SHOTS}/invoice-phone.png`, fullPage: true });
    await clerk.emulateMedia({ media: "print" });
    check(!(await clerk.getByRole("button", { name: "Print or save as PDF" }).isVisible()) && !(await clerk.getByTestId("invoice-pay").isVisible()) && (await clerk.getByRole("heading", { name: "How to pay" }).isVisible()), "on paper there are no buttons, but it says how to pay");
    const pdf = await (await browser.newContext({ colorScheme: "dark" })).newPage();
    await pdf.goto(link);
    await pdf.getByTestId("invoice").waitFor();
    await pdf.pdf({ path: `${SHOTS}/invoice.pdf`, format: "A4", printBackground: true, margin: { top: "12mm", bottom: "12mm", left: "12mm", right: "12mm" } });
    await pdf.emulateMedia({ media: "print" });
    check((await pdf.evaluate(() => getComputedStyle(document.documentElement).colorScheme)) !== "dark", "paper stays white in dark mode");
    await pdf.emulateMedia({ media: "screen" });
    await pdf.screenshot({ path: `${SHOTS}/invoice-dark.png`, fullPage: true });

    /* ---------- Paid, wrong, cancelled ---------- */
    card = await cardOf(owner, first, "Ann Baker");
    await card.getByRole("button", { name: "Paid in full" }).click();
    await card.getByText("Paid", { exact: true }).waitFor();
    await clerk.goto(link);
    check((await text(clerk.getByTestId("invoice-sums"))).endsWith("Paid −£84.00 Left to pay £0.00") && (await clerk.getByTestId("invoice-pay").count()) === 0, "once the booking is paid, the invoice says so");

    await card.getByTestId("invoice-badge").click();
    await owner.waitForURL("**/app/invoices?q=2027-0099");
    const rows = owner.getByTestId("invoice-row");
    await rows.first().waitFor();
    check((await rows.count()) === 1 && /£84 Paid/.test(await text(rows)), "the booking leads to its invoice in the list");
    await rows.first().locator("summary").first().click();
    await owner.screenshot({ path: `${SHOTS}/row-desktop.png`, fullPage: true });
    await rows.first().getByText("Something wrong on it?").click();
    const redo = rows.first().getByTestId("invoice-redo");
    await redo.getByLabel("Who is it for?").fill("Baker Brothers");
    await redo.getByRole("button", { name: /and make a new one/ }).click();
    await until(async () => (await pro.invoices()).length === 2);
    const [old, fixed] = await pro.invoices();
    check(old.voided_at && fixed.label === "2027-0100" && !fixed.voided_at && fixed.buyer.name === "Baker Brothers" && fixed.tax_minor === 1400, "a wrong invoice is cancelled and made again with the next number");
    await clerk.goto(link);
    check((await seen(clerk.getByTestId("invoice-void"))) && !(await text(clerk.getByTestId("invoice"))).includes("Baker Brothers"), "the old one says it's cancelled, and nothing of the new one");
    await clerk.goto(`${BASE}/i/${token()}`);
    check((await seen(clerk.getByText("This page could not be found."))) && (await clerk.getByTestId("invoice").count()) === 0, "a made-up link shows nothing");

    /* ---------- Clients take their own ---------- */
    await ann.goto(annPage);
    check((await text(ann.getByTestId("invoice-card"))).includes("2027-0100") && (await ann.getByTestId("invoice-card").locator("details").count()) === 0, "the client has the invoice on their booking page, and can't change what the owner filled in");
    await owner.goto(`${BASE}/app/settings/invoices`);
    await setup.waitFor();
    check((await setup.locator("#inv-next").inputValue()) === "2027-0101", "the settings show the next number");

    const bea = await visitor("bea");
    await details(bea, pro, "massage", 2, "11:00", "Bea");
    await bea.locator("select[name=count]").selectOption("2");
    await confirm(bea);
    const mine = bea.getByTestId("invoice-card");
    await mine.getByText("Need an invoice?").click();
    await mine.getByLabel("Your name or your company’s").fill("Bea Ltd");
    await mine.getByLabel(/^Address and tax number/).fill("9 Quay Street\nBristol");
    await mine.getByRole("button", { name: "Save" }).click();
    check(await seen(mine.getByText("Saved. We’ll put this on your invoice.")), "before the visit a client can say who it's for");
    const beas = await sql`select b.*, b.bill_to from bookings b join clients c on c.id = b.client_id where c.email = ${mail("bea")} order by b.start_at`;
    check(beas.length === 2 && beas.every((b) => b.bill_to?.name === "Bea Ltd") && (await pro.invoices()).length === 2, "for all their weekly visits, without making one yet");
    card = await cardOf(owner, beas[0], "Bea");
    await card.getByRole("button", { name: "Paid in full" }).click();
    await card.getByText("Paid", { exact: true }).waitFor();
    await bea.goto(`${BASE}/b/${beas[0].manage_token}`);
    await mine.getByText("Get my invoice").first().click();
    check((await mine.getByLabel("Your name or your company’s").inputValue()) === "Bea Ltd", "once it's paid, their details are there");
    await mine.getByRole("button", { name: "Get my invoice" }).click();
    check(await seen(mine.getByText("Here’s your invoice, 2027-0101.")), "and they take the invoice themselves");
    await bea.screenshot({ path: `${SHOTS}/client-phone.png`, fullPage: true });
    await mine.getByRole("link", { name: "Open or print" }).click();
    await bea.waitForURL("**/i/**");
    check((await text(bea.getByTestId("invoice-buyer"))) === "Bill to Bea Ltd 9 Quay Street Bristol", "it has their details on it");

    const cat = await visitor("cat");
    const visit = await pro.booked(massage, "Cat", { payment_status: "pay_at_visit", amount_due_minor: 5000, tax_minor: 0 });
    await cat.goto(`${BASE}/b/${visit.manage_token}`);
    const cats = cat.getByTestId("invoice-card");
    await cats.getByText("Get my invoice").first().click();
    await cats.getByRole("button", { name: "Get my invoice" }).click();
    check(await seen(cats.getByText("Here’s your invoice, 2027-0102.")), "after a visit, a client gets one that isn't paid yet too");
    const plain = (await pro.invoices()).at(-1);
    check(plain.total_minor === 5000 && plain.tax_minor === 833 && plain.tax.included, "a booking from before the tax was set up has it as a part of the price they agreed on");
    await cats.getByText("Add your company or address").click();
    await cats.getByLabel("Address and tax number").fill("Cat Street 7");
    await cats.getByRole("button", { name: "Make my new invoice" }).click();
    check(await seen(cats.getByText("Here’s your new invoice, 2027-0103.")), "one without details can be made again with them");
    check(await until(async () => (await cats.locator("details").count()) === 0), "but only once");
    const all = await pro.invoices();
    check(all.at(-1).label === "2027-0103" && all.at(-2).voided_at && all.at(-1).buyer.details === "Cat Street 7", "the first one is cancelled");

    /* ---------- Two at the same moment ---------- */
    const crowd = [];
    for (const who of ["Dan", "Eli", "Flo", "Gus"]) crowd.push(await pro.booked(massage, who, { payment_status: "paid", amount_due_minor: 5000, amount_paid_minor: 5000 }));
    const pages = await Promise.all(crowd.map(async (b) => {
      const p = await visitor("crowd");
      await p.goto(`${BASE}/b/${b.manage_token}`);
      await p.getByTestId("invoice-card").getByText("Get my invoice").first().click();
      return p;
    }));
    card = await cardOf(owner, crowd[0], "Dan");
    await card.getByRole("button", { name: "Invoice" }).click();
    await Promise.all([
      card.getByRole("button", { name: "Make the invoice" }).click(),
      ...pages.map((p) => p.getByTestId("invoice-card").getByRole("button", { name: "Get my invoice" }).click()),
    ]);
    await until(async () => (await pro.invoices()).length === 9);
    await owner.waitForTimeout(500);
    const labels = (await pro.invoices()).map((i) => i.label);
    check(labels.length === 9 && [...labels].sort().join() === Array.from({ length: 9 }, (_, n) => `2027-0${String(99 + n).padStart(3, "0")}`).join(), `five at once get four invoices, with no number twice or left out (${labels.slice(5)})`);

    /* ---------- The list and the file ---------- */
    await owner.goto(`${BASE}/app/invoices`);
    await rows.first().waitFor();
    check((await rows.count()) === 9 && /On 7 invoices/.test(await text(owner.getByTestId("invoice-sums"))), "the list has them all, and the sums leave cancelled ones out");
    const sums = await sql`select sum(total_minor)::int as total, sum(tax_minor)::int as tax from invoices where business_id = ${pro.id} and voided_at is null`;
    check((await text(owner.getByTestId("invoice-sums"))).includes(`£${(sums[0].total / 100).toLocaleString("en-US")}`) && (await text(owner.getByTestId("invoice-sums"))).endsWith("Still to be paid £50"), `they add up (${await text(owner.getByTestId("invoice-sums"))})`);
    await owner.screenshot({ path: `${SHOTS}/list-desktop.png`, fullPage: true });
    const count = async (query) => {
      await owner.goto(`${BASE}/app/invoices?${query}`);
      await owner.getByRole("search").waitFor();
      return rows.count();
    };
    check((await count("view=open")) === 1 && (await count("view=paid")) === 6 && (await count("view=cancelled")) === 2 && (await count("q=bea")) === 1 && (await count("period=last-year")) === 0 && (await count("period=toString")) === 9, "they can be searched and sorted out");
    const csv = await (await owner.request.get(`${BASE}/app/invoices/export?view=all`)).body();
    // A spreadsheet needs the mark in front to read "£" and accents.
    const lines = csv.subarray(3).toString("utf8").trim().split("\r\n");
    check(csv.subarray(0, 3).toString("hex") === "efbbbf" && lines.length === 10 && lines[0].startsWith("Number,Date,Status") && lines[1].startsWith("2027-0099,") && /,Cancelled,/.test(lines[1]) && /,0\.00,0\.00,0\.00,/.test(lines[1]), `the file has every number, and cancelled ones count for nothing (${lines.slice(0, 2).join(" // ")})`);
    check(/2027-0100,.*,GBP,70\.00,14\.00,84\.00,84\.00,VAT 20%: 14\.00/.test(lines[2]), "and plain figures with the tax apart");
    const bookingsFile = await (await owner.request.get(`${BASE}/app/bookings/export?view=all`)).text();
    check(/Tax in total,Invoice\r?\n/.test(bookingsFile) && bookingsFile.includes("£14,2027-0100"), "the bookings file has the tax and the invoice");
    const dump = await (await owner.request.get(`${BASE}/app/settings/export`)).text();
    check(JSON.parse(dump).invoices.length === 9 && !all.some((i) => dump.includes(i.token)), "the data export has them, without their links");

    /* ---------- The booking goes, the invoice stays ---------- */
    card = await cardOf(owner, visit, "Cat");
    await card.getByRole("button", { name: "Cancel" }).click();
    await until(async () => (await sql`select status from bookings where id = ${visit.id}`)[0].status === "cancelled");
    await count("q=2027-0103");
    check(/Booking cancelled/.test(await text(rows)), "the owner sees that the booking was cancelled");
    await rows.first().locator("summary").first().click();
    check(await seen(rows.first().getByTestId("invoice-off")), "and what to do about it");
    await cat.goto(`${BASE}/i/${all.at(-1).token}`);
    check((await seen(cat.getByTestId("invoice-off"))) && (await cat.getByTestId("invoice-pay").count()) === 0, "the invoice doesn't ask for money any more");
    await rows.first().getByRole("button", { name: "Cancel this invoice" }).click();
    check(await until(async () => (await pro.invoices()).find((i) => i.label === "2027-0103").voided_at), "the owner cancels it");

    /* ---------- By itself, once it's paid ---------- */
    await owner.goto(`${BASE}/app/settings/invoices`);
    await tax.getByText("My prices include it").click();
    await tax.getByRole("button", { name: "Save" }).click();
    await tax.getByText(/^Saved\. New bookings/).waitFor();
    await setup.getByLabel(/Email an invoice when a booking is paid in full/).check();
    await setup.getByLabel(/Clients can get their own invoice/).uncheck();
    await setup.locator("#inv-next").fill("2027-0100");
    await setup.getByRole("button", { name: "Save" }).click();
    check(await seen(setup.getByText("You’ve already used 2027-0107. Your next number can be 2027-0108 or higher.")), "a number can't be used twice");
    await setup.locator("#inv-next").fill("2027-0108");
    await setup.getByRole("button", { name: "Save" }).click();
    await setup.getByText("Saved.", { exact: true }).waitFor();
    const hal = await visitor("hal");
    await details(hal, pro, "massage", 3, "12:00", "Hal");
    check((await text(hal.getByTestId("price-tax"))) === "Includes £8.33 VAT (20%)", "with tax in the price, the form says how much");
    await confirm(hal);
    check((await hal.getByTestId("invoice-card").count()) === 0, "clients can't take invoices when the owner doesn't want that");
    const hals = await pro.last();
    check(hals.total_minor === 5000 && hals.tax_minor === 833 && (await listed("Massage")).includes("£50") && !(await listed("Massage")).includes("VAT"), "the price stays the same");
    card = await cardOf(owner, hals, "Hal");
    await card.getByRole("button", { name: "Paid in full" }).click();
    const auto = await got(mail("hal"), "Invoice 2027-0108 from Corner Studio");
    check(auto && /Paid/.test(auto.text) && !/To pay/.test(auto.text), "a paid booking gets its invoice by itself, by email");
    await hal.reload();
    check((await text(hal.getByTestId("invoice-card"))).includes("2027-0108"), "and on its page");
    const auto1 = (await pro.invoices()).at(-1);
    await hal.goto(`${BASE}/i/${auto1.token}`);
    check((await text(hal.getByTestId("invoice-sums"))) === "Total £50.00 Without VAT £41.67 VAT 20% £8.33 Paid −£50.00 Left to pay £0.00", "with the tax worked out of the price");
    await count("q=2027-0108");
    await rows.first().locator("summary").first().click();
    await rows.first().getByRole("button", { name: "Cancel this invoice" }).click();
    await until(async () => (await pro.invoices()).at(-1).voided_at);
    const missed = await pro.booked(massage, "Ivy", { payment_status: "paid", amount_due_minor: 5000, amount_paid_minor: 5000 });
    const ran = await cron();
    const after = await pro.invoices();
    check(ran.invoices?.made >= 1 && after.at(-1).booking_id === missed.id && after.at(-1).label === "2027-0109" && !after.some((i, n) => n > 9 && i.booking_id === hals.id), "the daily job makes good a missed one, and leaves a cancelled one alone");
    check(await got(mail("Ivy"), "Invoice 2027-0109"), "with its email");

    /* ---------- A gift card pays, and a new page can't email yet ---------- */
    const invoicing = { name: "Fresh", details: "", taxNumber: null, taxTitle: false, days: null, note: null, clients: true, autoSince: new Date(0).toISOString() };
    const fresh = await business("fresh", "free", { known: false, trial_ends_at: new Date(Date.now() + 86400000), invoicing: sql.json(invoicing) });
    const cut = await fresh.service("cut", "Cut");
    await sql`insert into gift_cards (business_id, number, code, token, status, currency, amount_minor, balance_minor, activated_at) values (${fresh.id}, 1001, ${`GIFT${stamp.toUpperCase()}`.slice(0, 12)}, ${token()}, 'active', 'GBP', 2000, 2000, now())`;
    const jo = await visitor("jo");
    await details(jo, fresh, "cut", 1, "10:00", "Jo");
    await confirm(jo);
    const jos = await fresh.last();
    await sql`update bookings set gift_minor = 2000, amount_paid_minor = 2000, payment_status = 'deposit_paid' where id = ${jos.id}`;
    const freshOwner = await signedIn(fresh.owner, devices["iPhone 13"]);
    card = await cardOf(freshOwner, jos, "Jo");
    await card.getByRole("button", { name: "Invoice" }).click();
    await freshOwner.screenshot({ path: `${SHOTS}/make-phone.png`, fullPage: true });
    await card.getByRole("button", { name: "Make the invoice" }).click();
    check(await seen(card.getByText(/^INV-1001 is ready, but it wasn’t emailed\. You can email invoices once your page is a day old/)), "a new page makes invoices, but can't email them to strangers");
    check(!mails(mail("jo")).some((m) => m.subject?.startsWith("Invoice")), "and nothing was sent");
    const [josInvoice] = await fresh.invoices();
    await jo.goto(`${BASE}/i/${josInvoice.token}`);
    check((await text(jo.getByTestId("invoice-sums"))) === "Total £50.00 Paid by gift card −£20.00 Left to pay £30.00" && (await text(jo.getByTestId("invoice-pay"))).includes("Corner Studio will send you the payment details."), "money from a gift card has its own line, and without tax there's none on it");
    const trial = await fresh.booked(cut, "Kay", { payment_status: "paid", amount_due_minor: 5000, amount_paid_minor: 5000 });
    await cron();
    check((await fresh.invoices()).some((i) => i.booking_id === trial.id), "the daily job works during a trial too");
    await freshOwner.goto(`${BASE}/app/invoices`);
    await freshOwner.getByTestId("invoice-row").first().waitFor();
    check(await fits(freshOwner), "the list fits a phone");
    await freshOwner.screenshot({ path: `${SHOTS}/list-phone.png`, fullPage: true });
    await freshOwner.goto(`${BASE}/app/settings/invoices`);
    await freshOwner.getByTestId("tax-form").waitFor();
    check(await fits(freshOwner), "and so do the settings");
    await freshOwner.screenshot({ path: `${SHOTS}/settings-phone.png`, fullPage: true });

    /* ---------- No longer on Pro ---------- */
    await sql`update businesses set plan = 'free' where id = ${pro.id}`;
    await count("");
    check((await rows.count()) === 11 && (await seen(owner.getByText("The invoices you’ve made stay here, and their links keep working."))), "on Free the invoices stay");
    await rows.filter({ hasText: "2027-0109" }).locator("summary").first().click();
    check((await owner.getByTestId("invoice-send").count()) === 0 && (await owner.getByText("Something wrong on it?").count()) === 0, "without making or emailing new ones");
    card = await cardOf(owner, beas[1], "Bea");
    check((await card.getByRole("button", { name: "Invoice" }).count()) === 0, "bookings have no button for it");
    await clerk.goto(`${BASE}/i/${fixed.token}`);
    check(await seen(clerk.getByTestId("invoice")), "old links still work");
    await owner.goto(`${BASE}/app/settings/invoices`);
    await tax.getByText("No tax", { exact: true }).click();
    await tax.getByRole("button", { name: "Save" }).click();
    check((await seen(owner.getByText("There’s no tax on your prices now."))) && (await sql`select tax from businesses where id = ${pro.id}`)[0].tax === null, "and the tax can still be taken off");
    check((await owner.getByTestId("tax-form").count()) === 0 && (await owner.getByTestId("invoices-form").count()) === 0, "after that it needs Pro again");
    const none = await business("none", "free");
    const freeOwner = await signedIn(none.owner);
    await freeOwner.goto(`${BASE}/app/invoices`);
    check((await seen(freeOwner.getByText("Invoices for your bookings"))) && (await freeOwner.getByRole("link", { name: "Set up invoices" }).count()) === 0, "a Free page is told that invoices come with Pro");
  } catch (e) {
    errors.push(`${e.name}: ${e.message}`.slice(0, 900));
    console.log(e.stack?.split("\n").filter((l) => l.includes("e2e-")).join("\n"));
  }
  await browser.close();
  await sql.end();
  if (errors.length) {
    console.log(`\n${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nAll invoice checks passed.");
})();
