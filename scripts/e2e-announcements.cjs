/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end: product announcements. A platform owner previews and sends the
 * announcement; every account gets a bell notification, opted-in accounts get an
 * email with an unsubscribe link, opted-out ones don't, and sending again only
 * reaches accounts that didn't have it. The unsubscribe page and the one-click
 * endpoint switch product emails off and back on.
 *   SERVER_LOG=… ADMIN_EMAILS=demo@calbuz.com (on the server) npm run test:e2e:announcements
 */
require("dotenv/config");
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SERVER_LOG = process.env.SERVER_LOG;
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/announcements";
const KEY = "2026-12-new-features";
const OWNER = "demo@calbuz.com";
const FOUNDER = "2026-12-founder-hello";
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!SERVER_LOG) {
  console.error("Set SERVER_LOG to the server's log file (emails are logged there without SMTP_URL).");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const errors = [];
const check = (cond, msg) => { if (!cond) { errors.push(msg); console.log("FAIL:", msg); } else console.log("ok:", msg); };
const seen = (loc, timeout = 8000) => loc.first().waitFor({ timeout }).then(() => true, () => false);
const log = () => fs.readFileSync(SERVER_LOG, "utf8");
const mailsTo = (email, subject = "New in CalBuz") => log().split("[email] to=").filter((m) => m.startsWith(email + " ") && m.includes(`subject="${subject}`));
async function until(fn, ms = 150000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 1000)); }
  return false;
}

async function session(browser, email, method = "password", options = {}) {
  const [user] = await sql`select id from users where email = ${email}`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method, verified_email)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', ${method}, ${method === "google" ? email : null})`;
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 950 }, ...options });
  await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  return ctx;
}
async function account(name, productEmails) {
  const stamp = crypto.randomBytes(4).toString("hex");
  const email = `news.${stamp}@example.com`;
  const [u] = await sql`insert into users (email, name, tour_done_at, product_emails) values (${email}, ${name}, now(), ${productEmails}) returning id, email_token`;
  const [b] = await sql`insert into businesses (owner_id, slug, name, timezone, country, currency) values (${u.id}, ${"e2e-news-" + stamp}, ${name + " Studio"}, 'UTC', 'GB', 'GBP') returning id`;
  return { id: u.id, email, token: u.email_token, business: b.id };
}
const notes = (biz) => sql`select title, href from notifications where business_id = ${biz} and kind = 'announcement'`;

(async () => {
  await sql`delete from announcement_deliveries where announcement_key in (${KEY}, ${FOUNDER})`;
  const fan = await account("Nia Fan", true);
  const quiet = await account("Quinn Quiet", false);
  const browser = await chromium.launch();

  /* ---------- Admin previews and sends ---------- */
  const admin = await session(browser, OWNER, "google", { deviceScaleFactor: 1 });
  const a = await admin.newPage();
  a.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  await a.goto(BASE + "/admin/announcements");
  check(await seen(a.getByRole("link", { name: "Announcements" })), "Announcements is in the admin navigation");
  const card = a.getByTestId(`announcement-${KEY}`);
  check(await seen(card), "the announcement is listed");
  const preview = card.frameLocator("iframe[title='Email preview']");
  check(await seen(preview.getByText("New in CalBuz this week, Alex")), "the email preview renders with a greeting");
  check(await seen(preview.getByText(/Routing forms \(Pro\)/)) && await seen(preview.getByText(/WhatsApp reminders \(all plans\)/)), "the preview lists each feature with its plan, WhatsApp reminders included");
  check(await seen(a.getByTestId("announcement-2026-12-whatsapp-reminders").getByText(/Only for accounts that already got/)), "the WhatsApp follow-up says when to use it");
  check(await seen(preview.getByRole("link", { name: "Unsubscribe" })), "the preview has an unsubscribe link");
  const [{ n: total }] = await sql`select count(*)::int as n from users`;
  check(await seen(card.getByRole("button", { name: `Send to ${total} accounts` })), `the button offers every account (${total})`);
  await a.screenshot({ path: `${SHOTS}/admin.png`, fullPage: true });
  await card.getByLabel(/I checked the preview/).check();
  await card.getByRole("button", { name: /Send to/ }).click();
  check(await seen(card.getByText("Sending started")), "sending starts in the background");

  // Sending pauses about 300 ms between emails, so allow time for every account in the database.
  const done = await until(async () => (await sql`select count(*)::int as n from announcement_deliveries where announcement_key = ${KEY}`)[0].n >= total, 20000 + total * 400, 1000);
  check(done, "every account is reached");
  const [fanRow] = await sql`select emailed_at, skipped from announcement_deliveries where announcement_key = ${KEY} and user_id = ${fan.id}`;
  const [quietRow] = await sql`select emailed_at, skipped from announcement_deliveries where announcement_key = ${KEY} and user_id = ${quiet.id}`;
  check(fanRow?.emailed_at && !fanRow.skipped, "an opted-in account is emailed");
  check(quietRow && !quietRow.emailed_at && quietRow.skipped === "opted_out", "an unsubscribed account is recorded as opted out");
  const fanMail = mailsTo(fan.email);
  check(fanMail.length === 1, "exactly one email went to the opted-in account");
  check(fanMail[0]?.includes(`/unsubscribe/${fan.token}`) && fanMail[0]?.includes("/features"), "the email links to the features page and its own unsubscribe page");
  check(mailsTo(quiet.email).length === 0, "no email went to the unsubscribed account");
  check((await notes(fan.business)).length === 1 && (await notes(quiet.business)).length === 1, "both accounts get one in-app notification");
  const [evt] = await sql`select actor_type, metadata from activity_events where key = 'announcement.sent' order by occurred_at desc limit 1`;
  check(evt?.actor_type === "staff", "the send is recorded as the staff member's");

  /* ---------- Sending again only reaches new accounts ---------- */
  await a.reload();
  check(await seen(card.getByText("Sent to everyone.")), "the page says everyone has it");
  const late = await account("Lee Late", true);
  await a.reload();
  await card.getByLabel(/I checked the preview/).check();
  await card.getByRole("button", { name: "Send to 1 accounts" }).click();
  check(await until(async () => mailsTo(late.email).length === 1, 30000), "a new account gets it on the next send");
  await new Promise((r) => setTimeout(r, 1500));
  check(mailsTo(fan.email).length === 1 && (await notes(fan.business)).length === 1, "nobody gets it twice");

  /* ---------- The founder's letter, sent to hand-picked addresses ---------- */
  const letter = a.getByTestId(`announcement-${FOUNDER}`);
  check(await seen(letter), "the founder's letter is listed");
  const lp = letter.frameLocator("iframe[title='Email preview']");
  check(await seen(lp.getByText("Howdy, Alex")) && await seen(lp.getByText("We've got your back")), "the letter preview greets by name and shows the promises");
  check(!(await lp.locator("img[src*='photo'], img[alt*='Burhan']").count()), "the letter has no photo");
  check((await letter.getByTestId("announcement-from").textContent())?.includes("burhan@calbuz.com"), "the letter comes from burhan@calbuz.com");
  const stamp2 = crypto.randomBytes(3).toString("hex");
  const outsider = `outsider.${stamp2}@example.com`;
  const named = `pat.${stamp2}@example.com`;
  const direct = letter.getByTestId("direct-send");
  await direct.getByLabel("Email addresses").fill(`Pat Person <${named}>\n${outsider}, not-an-address`);
  await direct.getByRole("button", { name: "Email these addresses" }).click();
  check(await seen(direct.getByText(/Not an email address: not-an-address/)), "a bad address is refused before anything is sent");
  check(mailsTo(outsider, "You're awesome").length === 0, "nothing is sent while the list has a bad address");
  await direct.getByLabel("Email addresses").fill(`Pat Person <${named}>\n${outsider}, ${fan.email}; ${quiet.email}\n${outsider}`);
  await direct.getByRole("button", { name: "Email these addresses" }).click();
  check(await seen(direct.getByText(/Sent to 3 addresses, each as its own email/), 30000), "three separate emails are sent");
  check(await seen(direct.getByText(new RegExp(`Skipped \\(unsubscribed from product news\\): ${quiet.email}`))), "an unsubscribed account is skipped");
  const patMail = mailsTo(named, "You're awesome");
  const outMail = mailsTo(outsider, "You're awesome");
  check(patMail.length === 1 && outMail.length === 1 && mailsTo(fan.email, "You're awesome").length === 1, "each address gets exactly one email of its own");
  check(!log().split("[email] to=").map((m) => m.split(" ")[0]).some((to) => to.includes(outsider) && to !== outsider), "no email is addressed to several people");
  check(patMail[0]?.includes("Howdy, Pat") && outMail[0]?.includes("Howdy 👋"), "a given name is used, and no name means a plain greeting");
  check(outMail[0]?.includes("Burhan sent this to you personally.") && !outMail[0]?.includes("/unsubscribe/"), "someone without an account gets no unsubscribe link");
  check(mailsTo(fan.email, "You're awesome")[0]?.includes(`/unsubscribe/${fan.token}`), "an account holder gets their own unsubscribe link");
  const [fanFounder] = await sql`select emailed_at from announcement_deliveries where announcement_key = ${FOUNDER} and user_id = ${fan.id}`;
  check(!!fanFounder?.emailed_at, "an account holder counts as reached");
  check((await sql`select 1 from notifications where business_id = ${fan.business} and kind = 'announcement' and title like 'A hello from Burhan%'`).length === 1, "an account holder also gets the bell notification");
  await direct.getByLabel("Email addresses").fill(fan.email);
  await direct.getByRole("button", { name: "Email these addresses" }).click();
  check(await seen(direct.getByText(/Sent to 1 address/), 30000), "an address can be sent again on purpose");
  check((await sql`select 1 from notifications where business_id = ${fan.business} and kind = 'announcement' and title like 'A hello from Burhan%'`).length === 1, "a repeat send adds no second notification");
  await letter.screenshot({ path: `${SHOTS}/founder.png` });

  /* ---------- The bell in the app ---------- */
  const owner = await session(browser, fan.email);
  const o = await owner.newPage();
  o.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  await o.goto(BASE + "/app");
  await o.getByRole("button", { name: /Notifications, \d+ new/ }).click();
  const item = o.getByRole("link", { name: /New: WhatsApp reminders, routing forms and more/ });
  check(await seen(item), "the announcement is in the bell");
  await o.screenshot({ path: `${SHOTS}/bell.png` });
  await item.click();
  await o.waitForURL(/\/features$/);
  check(await seen(o.getByRole("heading", { level: 1 })), "it opens the features page");

  /* ---------- Unsubscribe ---------- */
  await o.goto(`${BASE}/unsubscribe/${fan.token}`);
  check(await seen(o.getByRole("heading", { name: "Unsubscribe from product news?" })), "the unsubscribe page asks first (nothing changes on GET)");
  check((await sql`select product_emails from users where id = ${fan.id}`)[0].product_emails === true, "opening the link alone keeps emails on");
  await o.getByRole("button", { name: "Unsubscribe" }).click();
  check(await seen(o.getByText(/won't get product news emails/)), "unsubscribing confirms");
  check((await sql`select product_emails from users where id = ${fan.id}`)[0].product_emails === false, "product emails are off");
  await o.screenshot({ path: `${SHOTS}/unsubscribed.png` });
  await o.getByRole("button", { name: "Subscribe again" }).click();
  check(await seen(o.getByText("You're subscribed again.")), "subscribing again confirms");
  check((await sql`select product_emails from users where id = ${fan.id}`)[0].product_emails === true, "product emails are back on");
  await o.goto(`${BASE}/unsubscribe/00000000-0000-4000-8000-000000000000`);
  check(await seen(o.getByTestId("unsub-invalid")), "an unknown link says it isn't valid");

  const r1 = await fetch(`${BASE}/api/unsubscribe?t=${fan.token}`, { method: "POST", body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } });
  check(r1.status === 204, "one-click unsubscribe answers 204");
  check((await sql`select product_emails from users where id = ${fan.id}`)[0].product_emails === false, "one-click unsubscribe turns emails off");
  const r2 = await fetch(`${BASE}/api/unsubscribe?t=nope`, { method: "POST" });
  check(r2.status === 204, "an unknown token gets the same answer");

  /* ---------- Not for customers ---------- */
  const other = await session(browser, quiet.email, "google");
  const q = await other.newPage();
  const res = await q.goto(BASE + "/admin/announcements");
  check(!(await q.getByRole("button", { name: /Send to/ }).count()) && (res.status() === 404 || (await seen(q.getByText(/not found|404/i)))), "customers can't open the announcements console");

  await browser.close();
  for (const u of [fan, quiet, late]) await sql`delete from users where id = ${u.id}`;
  await sql.end();
  if (errors.length) { console.log("\n" + errors.length + " problem(s)"); process.exit(1); }
  console.log("\nALL GOOD");
})().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
