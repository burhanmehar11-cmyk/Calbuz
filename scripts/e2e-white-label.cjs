/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for white label: the settings page, a business's own booking domain, and nothing of
 * CalBuz's on the pages, emails and calendar files its clients get. Needs a running server on a LOCAL
 * database with the providers mocked and its log in a file:
 *
 *   npm run build
 *   INTEGRATIONS_MOCK=1 INTEGRATIONS_KEY=$(openssl rand -base64 32) INTEGRATIONS_MOCK_FILE=/tmp/integrations.jsonl \
 *   CRON_SECRET=e2e-cron ADMIN_EMAILS=demo@calbuz.com npm start > /tmp/server.log 2>&1
 *   INTEGRATIONS_MOCK_FILE=/tmp/integrations.jsonl CRON_SECRET=e2e-cron SERVER_LOG=/tmp/server.log \
 *   BASE_URL=http://localhost:3000 npm run test:e2e:white-label
 *
 * The booking domain is real to the browser: this script runs a small https proxy with its own
 * certificate in front of the server and maps the domain's name to it. The mock file says when the
 * domain's TXT record exists (domain_txt) and when the domain answers (domain_live).
 * Screenshots go to ./e2e-shots/white-label (or $SHOTS_DIR/white-label).
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const pickDay = require("./pick-day.cjs");
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/white-label";
const MOCK = process.env.INTEGRATIONS_MOCK_FILE;
const SERVER_LOG = process.env.SERVER_LOG;
const CRON = process.env.CRON_SECRET;
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!MOCK || !SERVER_LOG || !CRON) {
  console.error("Set INTEGRATIONS_MOCK_FILE, SERVER_LOG and CRON_SECRET (the same values as the server).");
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
async function until(fn, timeout = 15000, every = 250) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}
const mock = (line) => fs.appendFileSync(MOCK, JSON.stringify(line) + "\n");
/** One email from the server's log, with the "from" line printed above it. */
async function email(to, subject) {
  return until(() => {
    const log = fs.readFileSync(SERVER_LOG, "utf8");
    const at = log.lastIndexOf(`[email] to=${to} subject="${subject}`);
    if (at < 0) return null;
    const next = log.indexOf("\n[email", at + 10);
    const from = log.slice(0, at).trimEnd().split("\n").at(-1);
    return { from: from.startsWith(`[email-from] to=${to}`) ? from.split("from=")[1] : "default", text: log.slice(at, next < 0 ? undefined : next) };
  });
}
/** What of CalBuz's is in this text: the words around each mention. */
const mentions = (text) => [...text.matchAll(/calbuz/gi)].map((m) => text.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, " "));

/** An https front for the server, as the hosting provider gives a booking domain. */
function httpsFront(host) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "white-label-"));
  const [key, cert] = [path.join(dir, "key.pem"), path.join(dir, "cert.pem")];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "2", "-subj", `/CN=${host}`], { stdio: "ignore" });
  const to = new URL(BASE);
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
    const up = http.request(
      { host: to.hostname, port: to.port, method: req.method, path: req.url, headers: { ...req.headers, "x-forwarded-proto": "https", "x-forwarded-host": req.headers.host } },
      (r) => {
        res.writeHead(r.statusCode, r.headers);
        r.pipe(res);
      },
    );
    up.on("error", () => res.destroy());
    req.pipe(up);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ port: server.address().port, close: () => { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true }); } })));
}

(async () => {
  const stamp = Date.now().toString(36);
  const domain = `book-${stamp}.example.com`;
  const NAME = "Glow & Go Salon";

  async function makeBusiness(slug, name, plan) {
    const mail = `${slug}@example.com`;
    const [user] = await sql`insert into users (email, name) values (${mail}, 'Mia Glow') returning id`;
    const [biz] = await sql`
      insert into businesses (plan, owner_id, slug, name, timezone, country, currency, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days, brand_color)
      values (${plan}, ${user.id}, ${slug}, ${name}, 'UTC', 'US', 'USD', 0, 30, false, 30, '#0E7490') returning id`;
    for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 0, 1440)`;
    const [person] = await sql`insert into staff (business_id, name) values (${biz.id}, 'Ana') returning id`;
    const [svc] = await sql`
      insert into services (business_id, slug, name, kind, duration_minutes, price_minor, deposit_minor)
      values (${biz.id}, 'colour', 'Colour session', 'one_on_one', 30, 10000, 0) returning id`;
    await sql`insert into service_staff (service_id, staff_id) values (${svc.id}, ${person.id})`;
    const token = crypto.randomBytes(32).toString("base64url");
    await sql`insert into sessions (id, user_id, expires_at, auth_method) values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;
    return { id: biz.id, slug, mail, token, name, service: svc.id };
  }
  const biz = await makeBusiness(`e2e-glow-${stamp}`, NAME, "free");
  const other = await makeBusiness(`e2e-other-${stamp}`, "Other Studio", "free");
  const row = async () => (await sql`select * from businesses where id = ${biz.id}`)[0];

  const front = await httpsFront(domain);
  // Everything here is on this machine, so a proxy set for the shell must not get the domain's requests.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(https?|all)_proxy$/i.test(k)));
  const browser = await chromium.launch({ env, args: [`--host-resolver-rules=MAP ${domain}:443 127.0.0.1:${front.port}`] });
  const watch = (pg, who) => {
    pg.on("pageerror", (e) => errors.push(`${who} pageerror: ${e.message}`));
    pg.on("console", (m) => {
      if (m.type() === "error" && !/404|Failed to load resource/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
  };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "UTC" });
  await ctx.addCookies([{ name: "calbuz_session", value: biz.token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const o = await ctx.newPage();
  watch(o, "owner");
  o.setDefaultTimeout(12000);
  const client = await browser.newContext({ ...devices["iPhone 13"], timezoneId: "UTC", ignoreHTTPSErrors: true });
  const c = await client.newPage();
  watch(c, "client");
  c.setDefaultTimeout(12000);
  /** A plain request to the booking domain, redirects not followed. */
  const at = (url, method = "get") => client.request.fetch(`https://127.0.0.1:${front.port}${url}`, { method, headers: { host: domain }, maxRedirects: 0 });

  let n = 0;
  async function book(origin, slug) {
    n++;
    const mail = `client${n}.${stamp}@example.com`;
    await c.goto(`${origin}/${slug}/colour`);
    // Tomorrow, so there are enough times whatever the hour; each booking takes its own.
    await pickDay(c, 1);
    const slot = c.locator("button", { hasText: /^\d{1,2}:\d{2}/ }).nth(n);
    await slot.waitFor();
    await slot.click();
    await c.getByRole("button", { name: "Continue" }).click();
    await c.getByLabel("Your name").fill("Zoe Client");
    await c.locator("#phone").fill(`+1415555${String(2000 + n)}`);
    await c.locator("#email").fill(mail);
    await c.getByRole("button", { name: "Confirm booking" }).click();
    await c.waitForURL("**/b/**", { timeout: 15000 });
    const url = new URL(c.url());
    return { origin: url.origin, token: url.pathname.split("/")[2], mail };
  }

  /* ---------- Free: CalBuz's badge, and the settings page offers Pro ---------- */
  await o.goto(`${BASE}/app/settings/white-label`);
  check(await seen(o.getByText("White label: your brand everywhere, none of ours")), "Free: the White label page is locked");
  check(!(await o.getByTestId("domain-form").count()), "Free: no domain form");
  const free = await (await c.goto(`${BASE}/${biz.slug}`)).text();
  check(await seen(c.getByText("Booking by CalBuz")), "Free: booking page shows the CalBuz badge");
  check(/<meta property="og:site_name" content="CalBuz"/.test(free) && !free.includes("/api/brand/"), "Free: CalBuz's own preview and icon");
  check((await client.request.get(`${BASE}/api/brand/${biz.slug}/icon`)).status() === 404, "Free: no brand pictures");
  const freeBooking = await book(BASE, biz.slug);
  const freeMail = await email(freeBooking.mail, "Confirmed: Colour session");
  check(freeMail?.from === "default" && /by CalBuz/.test(freeMail.text), "Free: the client's email is sent by CalBuz");

  /* ---------- Trial: the business's look, with one line about who sent the email ---------- */
  await sql`update businesses set trial_ends_at = now() + interval '10 days' where id = ${biz.id}`;
  const trialBooking = await book(BASE, biz.slug);
  const trialMail = await email(trialBooking.mail, "Confirmed: Colour session");
  check(trialMail?.from.startsWith(`"${NAME} via CalBuz" <`), "Trial: the email comes from the business via CalBuz");
  check(trialMail && mentions(trialMail.text.replaceAll(BASE, "")).length === 1, "Trial: one line in the email mentions CalBuz");
  await o.goto(`${BASE}/app/settings/white-label`);
  check(await seen(o.getByText(/It goes when you subscribe/)), "Trial: the settings page says the line goes when they subscribe");

  /* ---------- Pro: connect a domain ---------- */
  await sql`update businesses set plan = 'starter', trial_ends_at = null where id = ${biz.id}`;
  await o.reload();
  check((await o.getByTestId("white-label-list").getByText("On", { exact: true }).count()) === 4, "Pro: pages, previews, emails and calendar files are on");
  const loaded = await until(() => o.getByTestId("white-label-preview").locator("img").evaluateAll((l) => l.every((i) => i.complete && i.naturalWidth > 0)));
  check(loaded, "the link preview and icon are drawn");
  await o.getByLabel(/Choose the address/).fill("example.com");
  await o.getByRole("button", { name: /Verify domain/ }).click();
  check(await seen(o.getByText(/Enter a subdomain of a domain you own/)), "a bare domain is refused");
  await o.getByLabel(/Choose the address/).fill(`https://${domain.toUpperCase()}/`);
  check(await seen(o.getByTestId("domain-records").getByText(`_calbuz.${domain}`)), "the DNS records are for the domain being typed");
  await o.screenshot({ path: `${SHOTS}/01-settings.png`, fullPage: true });
  await o.getByRole("button", { name: /Verify domain/ }).click();
  check(await seen(o.getByText(/can't see the TXT record yet/)), "without the TXT record the domain is refused");
  check((await row()).custom_domain === null, "nothing saved until ownership is proved");
  mock({ type: "domain_txt", domain });
  await o.getByRole("button", { name: /Verify domain/ }).click();
  const status = o.getByTestId("domain-status");
  check(await seen(status.filter({ hasText: "connecting it" })), "verified, and waiting to go live");
  check((await row()).custom_domain === domain && (await row()).custom_domain_live_at === null, "domain saved, not live");
  const team = await email("demo@calbuz.com", `Connect a booking domain: ${domain}`);
  check(team && team.text.includes("Settings → Domains"), "the CalBuz team is told to connect it");
  const waiting = await book(BASE, biz.slug);
  check(waiting.origin === BASE, "until it's live, clients stay on CalBuz's address");
  await o.getByRole("button", { name: "Check again" }).click();
  check(await seen(o.getByText(/Not live yet/)), "Check again says it isn't live yet");
  mock({ type: "domain_live", domain, live: "1" });
  await o.getByRole("button", { name: "Check again" }).click();
  check(await seen(o.locator('[data-testid="domain-status"][data-live="1"]')), "Check again finds the domain live");
  await o.screenshot({ path: `${SHOTS}/02-domain-live.png`, fullPage: true });
  await o.goto(`${BASE}/app/settings/share`);
  check((await o.content()).includes(`https://${domain}`), "Share & embed gives links on the domain");

  /* ---------- Clients on the domain: nothing of CalBuz's ---------- */
  const home = await c.goto(`https://${domain}/`);
  const source = await home.text();
  check(home.status() === 200 && (await seen(c.getByText(NAME))), "the domain opens the booking page");
  check(mentions(source).length === 0, `booking page source never mentions CalBuz ${JSON.stringify(mentions(source).slice(0, 5))}`);
  check((await c.title()) === `Book a time with ${NAME}`, "tab title is the business's");
  const head = await c.evaluate(() => ({
    icons: [...document.querySelectorAll('link[rel*="icon"]')].map((l) => l.href),
    manifest: !!document.querySelector('link[rel="manifest"]'),
    canonical: document.querySelector('link[rel="canonical"]')?.href,
    site: document.querySelector('meta[property="og:site_name"]')?.content,
    image: document.querySelector('meta[property="og:image"]')?.content,
    twitter: document.querySelector('meta[name="twitter:image"]')?.content,
    app: document.querySelector('meta[name="apple-mobile-web-app-title"]')?.content,
  }));
  check(head.icons.length === 2 && head.icons.every((i) => i.startsWith(`https://${domain}/api/brand/${biz.slug}/`)), "tab and home screen icons are the business's");
  check(!head.manifest && head.site === NAME && head.app === NAME && head.canonical?.replace(/\/$/, "") === `https://${domain}`, "no CalBuz app file; name and address are the business's");
  check(head.image?.startsWith(`https://${domain}/api/brand/`) && head.twitter === head.image, "link preview picture is the business's");
  const picture = await at(new URL(head.image).pathname + new URL(head.image).search);
  check(picture.status() === 200 && picture.headers()["content-type"] === "image/png" && (await picture.body()).readUInt32BE(16) === 1200, "the preview picture is a 1200 px PNG");
  await c.screenshot({ path: `${SHOTS}/03-domain-home.png`, fullPage: true });

  await sql`update services set deposit_minor = 2500 where id = ${biz.service}`;
  await o.goto(`${BASE}/app/integrations`);
  await o.getByRole("link", { name: "Connect Stripe" }).click();
  await o.waitForURL("**/app/integrations?connected=stripe", { timeout: 15000 });
  const mine = await book(`https://${domain}`, biz.slug);
  check(mine.origin === `https://${domain}`, "booked, and still on the domain");
  check(await seen(c.getByTestId("pay-online")), "the booking page offers online payment");
  check(mentions(await c.content()).length === 0, `booking confirmation never mentions CalBuz ${JSON.stringify(mentions(await c.content()).slice(0, 5))}`);
  check((await c.title()) === `Your booking · ${NAME}`, "booking page title is the business's");
  await c.screenshot({ path: `${SHOTS}/04-domain-booking.png`, fullPage: true });
  await c.getByRole("button", { name: "Pay $25 by card" }).click();
  await c.waitForURL("**/api/payments/mock/checkout**");
  await c.getByRole("button", { name: "Pay" }).click();
  await c.waitForURL(`https://${domain}/b/${mine.token}?pay=paid`);
  check(await seen(c.getByTestId("pay-flash").filter({ hasText: "Payment received" })), "paid, and back on the domain");
  await c.goto(`https://${domain}/b/${mine.token}/reschedule`);
  check(await seen(c.getByRole("heading", { name: /new time|Change your time|Pick/i })), "the change-time page opens on the domain");
  check(mentions(await c.content()).length === 0 && (await c.title()) === `Change your time · ${NAME}`, "change-time page is the business's");

  const mail = await email(mine.mail, "Confirmed: Colour session");
  check(mail?.from.startsWith(`"${NAME}" <`), "the client's email comes from the business's name");
  check(mail && mail.text.includes(`https://${domain}/b/${mine.token}`) && mentions(mail.text).length === 0, `the email links to the domain and never mentions CalBuz ${JSON.stringify(mail && mentions(mail.text))}`);
  const ics = await (await at(`/b/${mine.token}/invite.ics`)).text();
  // The event's id keeps its old form for bookings made before 2027 (src/server/email.ts); calendars never show it.
  check(ics.includes(`https://${domain}/b/${mine.token}`) && mentions(ics.replace(/^UID:.*$/m, "")).length === 0, "the calendar file is the business's");

  /* ---------- The waiting list, on the domain ---------- */
  await sql`update services set waitlist = true where id = ${biz.service}`;
  await c.goto(`https://${domain}/`);
  await c.getByRole("link", { name: /Colour session/ }).first().click();
  await c.getByRole("button", { name: /Join the waiting list/ }).first().click();
  const waiter = `waiter.${stamp}@example.com`;
  await c.locator("#wait-name").fill("Wanda Waiter");
  await c.locator("#wait-email").fill(waiter);
  await c.getByRole("button", { name: "Join the waiting list", exact: true }).click();
  // This business never closes, so there's always something open.
  await c.getByRole("button", { name: "None of these work, join the list" }).click();
  check(await seen(c.getByTestId("waitlist-joined")), "a client joins the waiting list on the domain");
  const listed = await email(waiter, "You're on the waiting list: Colour session");
  const place = listed?.text.match(new RegExp(`https://${domain}/w/[\\w-]+`))?.[0];
  check(!!place && mentions(listed.text).length === 0, "the email about it links to the domain and never mentions CalBuz");
  await c.goto(place);
  check(await seen(c.getByTestId("waitlist-request")) && mentions(await c.content()).length === 0 && (await c.title()) === `Waiting list · ${NAME}`, "and so does its page");

  /* ---------- A colleague's copy, on the domain ---------- */
  const [colleague, copyToken] = [`colleague.${stamp}@example.com`, crypto.randomBytes(18).toString("base64url")];
  await sql`insert into booking_copies (business_id, email, status, token) values (${biz.id}, ${colleague}, 'on', ${copyToken})`;
  await book(`https://${domain}`, biz.slug);
  const copied = await email(colleague, "Booked: Colour session");
  check(copied?.text.includes(`https://${domain}/c/${copyToken}`) && copied.from.startsWith(`"${NAME}" <`) && mentions(copied.text).length === 0, "a colleague's copy links to the domain and never mentions CalBuz");
  await c.goto(`https://${domain}/c/${copyToken}`);
  check(await seen(c.getByTestId("copy-details")) && mentions(await c.content()).length === 0 && (await c.title()) === `Copies of booking emails · ${NAME}`, "and so does the page to stop them");
  check((await at(`/api/copies/stop?t=${copyToken}`, "post")).status() === 204 && (await sql`select status from booking_copies where token = ${copyToken}`)[0].status === "stopped", "which a mail app can do by itself");

  /* ---------- A gift card, on the domain ---------- */
  const buyer = `buyer.${stamp}@example.com`;
  await sql`update businesses set gift_cards = ${sql.json({ selling: true, amounts: [5000], other: false, months: null, note: null })} where id = ${biz.id}`;
  await c.goto(`https://${domain}/`);
  await c.getByTestId("gift-link").click();
  await c.waitForURL("**/buy/gift-card");
  await c.locator("#buyerName").fill("Bea Buyer");
  await c.locator("#buyerEmail").fill(buyer);
  await c.getByRole("button", { name: "Order the gift card" }).click();
  await c.waitForURL(`https://${domain}/g/**`);
  check(await seen(c.getByTestId("gift-pay")) && mentions(await c.content()).length === 0 && (await c.title()) === `Gift card · ${NAME}`, "a gift card is ordered on the domain, without CalBuz's name");
  const giftMail = await email(buyer, "Your gift card order:");
  check(giftMail?.text.includes(c.url()) && mentions(giftMail.text).length === 0, "the email about it links to the domain and never mentions CalBuz");
  await sql`insert into gift_cards (business_id, number, code, token, status, currency, amount_minor, balance_minor) values (${other.id}, 1001, 'ABCD-EFGH-JKMN', ${`other-${stamp}-gift-card-token`}, 'active', 'USD', 5000, 5000)`;
  check((await at(`/g/other-${stamp}-gift-card-token`)).status() === 404, "another business's gift card isn't served");

  /* ---------- An invoice, on the domain ---------- */
  const cron = () => client.request.get(`${BASE}/api/cron/reminders`, { headers: { Authorization: `Bearer ${CRON}` }, timeout: 60000 });
  // Invoices are only emailed from a page that's a day old and has had its first visit.
  await sql`update bookings set start_at = now() - interval '3 hours', end_at = now() - interval '2 hours' where manage_token = ${freeBooking.token}`;
  await sql`update businesses set created_at = now() - interval '2 days', invoicing = ${sql.json({ name: NAME, details: "1 Main Street", taxNumber: null, taxTitle: false, days: null, note: null, clients: true, autoSince: new Date(Date.now() - 3600000).toISOString() })} where id = ${biz.id}`;
  await sql`update bookings set payment_status = 'paid', amount_paid_minor = 10000, amount_due_minor = 10000 where manage_token = ${mine.token}`;
  await cron();
  const invoiceMail = await email(mine.mail, `Invoice INV-1001 from ${NAME}`);
  const invoiceLink = invoiceMail?.text.match(new RegExp(`https://${domain}/i/[\\w-]+`))?.[0];
  check(!!invoiceLink && invoiceMail.from.startsWith(`"${NAME}" <`) && mentions(invoiceMail.text).length === 0, "the email with an invoice links to the domain and never mentions CalBuz");
  await c.goto(invoiceLink);
  check((await seen(c.getByTestId("invoice"))) && mentions(await c.content()).length === 0 && (await c.title()) === `Invoice INV-1001 · ${NAME}`, "and neither does the invoice");
  await c.goto(`https://${domain}/b/${mine.token}`);
  check((await c.getByRole("link", { name: "Open or print" }).getAttribute("href")) === invoiceLink, "the client's booking page links to it on the domain");
  await sql`
    insert into invoices (business_id, label, token, currency, seller, buyer, lines, total_minor, issued_on, visit_on)
    values (${other.id}, 'INV-1001', ${`other-${stamp}-invoice-token`}, 'USD', ${sql.json({ name: "Other Studio", details: "", taxNumber: null, taxTitle: false })}, ${sql.json({ name: "Someone", details: "" })}, ${sql.json([{ text: "Colour session", note: null, quantity: 1, amountMinor: 5000 }])}, 5000, current_date, current_date)`;
  check((await at(`/i/other-${stamp}-invoice-token`)).status() === 404, "another business's invoice isn't served");

  /* ---------- What else the domain answers ---------- */
  const robots = await at("/robots.txt");
  check(robots.status() === 200 && mentions(await robots.text()).length === 0, "robots.txt is neutral");
  for (const file of ["/sitemap.xml", "/llms.txt", "/manifest.webmanifest", "/icon.svg", "/opengraph-image.png"]) check((await at(file)).status() === 404, `${file} isn't served`);
  for (const page of ["/login", "/pricing", "/app", `/${other.slug}`]) {
    const r = await at(page);
    check(r.status() === 303 && r.headers().location === `https://${domain}/`, `${page} goes to the booking page`);
  }
  const elsewhere = await book(BASE, other.slug);
  check((await at(`/b/${elsewhere.token}`)).status() === 404, "another business's booking isn't served");
  check((await at("/api/integrations/google/start")).status() === 404, "CalBuz's own API isn't served");
  check((await (await at("/api/domain-check")).text()) === crypto.createHash("sha256").update(`booking-domain:${biz.id}`).digest("hex"), "the domain proves whose it is");
  const poll = await at(`/api/queue/${mine.token}`);
  check(poll.status() === 404 && (await poll.json()).error === "not_found", "live queue calls reach the server");
  const old = await client.request.get(`${BASE}/b/${mine.token}?pay=paid`, { maxRedirects: 0 });
  check(old.headers().location === `https://${domain}/b/${mine.token}?pay=paid` || (await old.text()).includes(`https://${domain}/b/${mine.token}?pay=paid`), "a CalBuz booking link goes on to the domain");

  /* ---------- Team: the business's brand in the dashboard too ---------- */
  const shell = async (pg) => ({
    tab: await until(async () => (await pg.title()).endsWith(NAME) && (await pg.title())),
    icon: await pg.evaluate(() => document.querySelector('link[rel="icon"]')?.getAttribute("href")),
    brand: await pg.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-brand").trim().toLowerCase()),
    logos: await pg.locator('[aria-label="CalBuz"]').count(),
  });
  await o.goto(`${BASE}/app/settings/white-label`);
  check((await seen(o.getByRole("link", { name: "On Team" }).first())) && !(await o.getByTestId("dashboard-card").count()), "Pro: the brand in the dashboard is offered on Team");
  await sql`update businesses set plan = 'business' where id = ${biz.id}`;
  await o.reload();
  await o.getByTestId("dashboard-card").waitFor();
  check((await seen(o.locator('aside [aria-label="CalBuz"]'))) && (await o.title()) === "White label · CalBuz" && !(await o.getByTestId("own-logo").count()), "Team: CalBuz's logo until the owner changes it");
  await o.getByLabel(/Show my brand in the dashboard/).check();
  await o.getByTestId("dashboard-card").getByRole("button", { name: "Save" }).click();
  check(await seen(o.getByText("Saved. Your dashboard has your brand now.")), "the brand in the dashboard is turned on");
  check(await seen(o.locator("aside").getByTestId("own-logo").filter({ hasText: NAME })), "the menu shows the business's name at once");
  await o.screenshot({ path: `${SHOTS}/05-dashboard-setting.png`, fullPage: true });
  await sql`update users set tour_done_at = now() where email = ${biz.mail}`;
  for (const [page, tab] of [["", "Today"], ["/bookings", "Bookings"], ["/settings/white-label", "White label"]]) {
    await o.goto(`${BASE}/app${page}`);
    await o.locator("aside").getByTestId("own-logo").waitFor();
    const s = await shell(o);
    check(s.tab === `${tab} · ${NAME}` && s.icon?.startsWith(`/api/brand/${biz.slug}/icon`) && s.brand === "#0e7490" && s.logos === 0, `/app${page} is the business's: tab, icon, colour and logo ${JSON.stringify(s)}`);
  }
  await o.goto(`${BASE}/app`);
  await o.locator("aside").getByTestId("own-logo").waitFor();
  await o.screenshot({ path: `${SHOTS}/06-dashboard.png` });
  await o.evaluate(() => document.documentElement.classList.add("dark"));
  await sleep(500); // colours fade over
  await o.screenshot({ path: `${SHOTS}/07-dashboard-dark.png` });
  await o.evaluate(() => document.documentElement.classList.remove("dark"));
  await sleep(500);
  await o.setViewportSize({ width: 390, height: 844 });
  await o.screenshot({ path: `${SHOTS}/08-dashboard-phone.png` });
  check(await o.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the long name fits on a phone");
  await o.setViewportSize({ width: 1280, height: 900 });
  await o.goto(`${BASE}/login`);
  await o.waitForURL((u) => u.pathname === "/app");
  check(!o.url().includes("hello=") && !(await o.evaluate(() => document.documentElement.hasAttribute("data-splash"))), "no CalBuz animation on the way in");

  // Someone on the team, in the schedule they open with their own login.
  const [helper] = await sql`insert into users (email, name) values (${`helper.${stamp}@example.com`}, 'Hana Helper') returning id`;
  const helperToken = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method) values (${crypto.createHash("sha256").update(helperToken).digest("hex")}, ${helper.id}, now() + interval '1 day', 'password')`;
  await sql`update staff set portal_token_hash = ${`member:${helper.id}`} where business_id = ${biz.id}`;
  const team2 = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "UTC" });
  await team2.addCookies([{ name: "calbuz_session", value: helperToken, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const h = await team2.newPage();
  watch(h, "staff");
  await h.goto(`${BASE}/m/staff`);
  check(await seen(h.getByTestId("own-logo").filter({ hasText: NAME })), "staff see the business's logo over their schedule");
  const s = await shell(h);
  check(s.tab === `Staff schedule · ${NAME}` && s.brand === "#0e7490" && s.logos === 0, `and its name in the tab ${JSON.stringify(s)}`);
  await h.screenshot({ path: `${SHOTS}/09-staff.png` });

  await o.goto(`${BASE}/app/settings/white-label`);
  await o.getByLabel(/Show my brand in the dashboard/).uncheck();
  await o.getByTestId("dashboard-card").getByRole("button", { name: "Save" }).click();
  check((await seen(o.getByText("Saved. Your dashboard shows CalBuz again."))) && (await seen(o.locator('aside [aria-label="CalBuz"]'))), "turned off, CalBuz's logo is back");
  await sql`update businesses set dashboard_brand = true, plan = 'starter' where id = ${biz.id}`;
  await o.goto(`${BASE}/app/bookings`);
  check((await seen(o.locator('aside [aria-label="CalBuz"]'))) && !(await o.getByTestId("own-logo").count()) && !(await o.getByTestId("own-colours").count()), "without Team it waits");

  /* ---------- The domain stops working: links go back, the owner hears ---------- */
  mock({ type: "domain_live", domain, live: "0" });
  await cron();
  check((await row()).custom_domain_live_at !== null, "a domain checked today isn't checked again");
  await sql`update businesses set custom_domain_checked_at = now() - interval '1 day' where id = ${biz.id}`;
  await cron();
  check((await row()).custom_domain_live_at === null, "the daily job notices the domain is down");
  const down = await email(biz.mail, `Your booking domain needs a look: ${domain}`);
  check(down && /links in emails use your CalBuz address again/.test(down.text), "the owner is told");
  const during = await book(BASE, biz.slug);
  const duringMail = await email(during.mail, "Confirmed: Colour session");
  check(during.origin === BASE && duringMail.text.includes(`${BASE}/b/${during.token}`), "links use CalBuz's address again");
  mock({ type: "domain_live", domain, live: "1" });
  await sql`update businesses set custom_domain_checked_at = now() - interval '1 day' where id = ${biz.id}`;
  await cron();
  check((await row()).custom_domain_live_at !== null && !!(await email(biz.mail, `${domain} is live`)), "back up: links return to it and the owner is told");

  /* ---------- Back to Free: links already sent keep working ---------- */
  await sql`update businesses set plan = 'free' where id = ${biz.id}`;
  const gone = await at("/");
  check(gone.status() === 303 && gone.headers().location === `https://www.calbuz.com/${biz.slug}`, "after a downgrade the domain leads to the CalBuz page");
  check((await at(`/b/${mine.token}?x=1`)).headers().location === `https://www.calbuz.com/b/${mine.token}?x=1`, "and booking links to theirs");
  await o.goto(`${BASE}/app/settings/white-label`);
  await o.getByRole("button", { name: "Disconnect domain" }).click();
  check(await until(async () => (await row()).custom_domain === null), "a downgraded owner can disconnect the domain");
  check(!!(await email("demo@calbuz.com", `Remove a booking domain: ${domain}`)), "the CalBuz team is told to remove it");
  check((await at("/")).status() === 404, "a disconnected domain serves nothing");

  await browser.close();
  front.close();
  await sql.end();
  console.log(errors.length ? `\n${errors.length} FAILED\n${errors.join("\n")}` : "\nALL GOOD");
  process.exit(errors.length ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
