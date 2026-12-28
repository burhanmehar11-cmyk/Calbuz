/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end: a Pro business connects Slack (team chat), HubSpot and Mailchimp
 * by pasting a URL or key, then a client books, moves and cancels: each app is
 * told about every change. Runs against a server with the integrations mock:
 *   INTEGRATIONS_MOCK=1 INTEGRATIONS_KEY=… INTEGRATIONS_MOCK_FILE=mock.jsonl npm start
 *   INTEGRATIONS_MOCK_FILE=mock.jsonl npm run test:e2e:apps
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const pickDay = require("./pick-day.cjs");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const MOCK_FILE = process.env.INTEGRATIONS_MOCK_FILE;
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/apps";
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!MOCK_FILE) {
  console.error("Set INTEGRATIONS_MOCK_FILE to the file the server writes.");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const errors = [];
const check = (cond, msg) => { if (!cond) { errors.push(msg); console.log("FAIL:", msg); } else console.log("ok:", msg); };
const seen = (loc, timeout = 8000) => loc.first().waitFor({ timeout }).then(() => true, () => false);
const until = async (fn, timeout = 12000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 250));
  }
  return null;
};
const lines = () => (fs.existsSync(MOCK_FILE) ? fs.readFileSync(MOCK_FILE, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

(async () => {
  const stamp = Date.now().toString(36);
  const [user] = await sql`insert into users (email, name, tour_done_at) values (${`apps.${stamp}@example.com`}, 'Asha Apps', now()) returning id`;
  const slug = `e2e-apps-${stamp}`;
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days)
    values ('starter', ${user.id}, ${slug}, 'Asha Studio', 'UTC', 'GB', 'GBP', 0, 30, false, 30) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 0, 1440)`;
  await sql`insert into services (business_id, slug, name, kind, duration_minutes, price_minor, deposit_minor)
    values (${biz.id}, 'session', 'Strategy session', 'one_on_one', 30, 0, 0)`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const o = await ctx.newPage();
  o.on("pageerror", (e) => errors.push("pageerror: " + e.message));

  /* ---------- Connect the three apps ---------- */
  await o.goto(BASE + "/app/integrations");
  const chat = o.getByTestId("connect-team_chat");
  await chat.getByLabel("Incoming webhook URL").fill("https://hooks.slack.com.evil.example/services/T1/B2/x");
  await chat.getByRole("button", { name: "Connect channel" }).click();
  check(await seen(chat.getByText(/Paste an incoming webhook URL/)), "a look-alike Slack address is refused");
  await chat.getByLabel("Incoming webhook URL").fill("https://hooks.slack.com/services/T0001/B0002/abcDEF123");
  await chat.getByRole("button", { name: "Connect channel" }).click();
  check(await seen(o.getByTestId("app-team_chat").getByText("Slack")), "Slack connected");

  const hs = o.getByTestId("connect-hubspot");
  await hs.getByLabel("HubSpot private app token").fill(["pat", "na1", "0a1b2c3d-1111-2222-3333-444455556666"].join("-"));
  await hs.getByRole("button", { name: "Connect HubSpot" }).click();
  check(await seen(o.getByTestId("app-hubspot")), "HubSpot connected");

  const mc = o.getByTestId("connect-mailchimp");
  await mc.getByLabel("Mailchimp API key").fill("0123456789abcdef".repeat(2) + "-us21");
  await mc.getByLabel("Mailchimp audience ID").fill("a1b2c3d4e5");
  await mc.getByRole("button", { name: "Connect Mailchimp" }).click();
  check(await seen(o.getByTestId("app-mailchimp")), "Mailchimp connected");
  const conns = await sql`select provider, access_token_enc from integration_connections where business_id = ${biz.id}`;
  check(conns.length === 3 && conns.every((c) => c.access_token_enc && !c.access_token_enc.includes("pat-na1") && !c.access_token_enc.includes("hooks.slack")), "URLs and keys stored sealed");
  await o.screenshot({ path: SHOTS + "/01-connected.png", fullPage: true });

  /* ---------- A client books, moves, then cancels ---------- */
  const cctx = await browser.newContext({ ...devices["iPhone 13"], timezoneId: "UTC" });
  const c = await cctx.newPage();
  c.on("pageerror", (e) => errors.push("client pageerror: " + e.message));
  const MAIL = `client.apps.${stamp}@example.com`;
  await c.goto(`${BASE}/${slug}/session`);
  await c.locator("button", { hasText: /^\d{1,2}:\d{2}/ }).first().click();
  await c.getByRole("button", { name: "Continue" }).click();
  await c.getByLabel("Your name").fill("Lina Client");
  await c.getByLabel("WhatsApp number").fill("07400 123456");
  await c.locator("#email").fill(MAIL);
  await c.getByRole("button", { name: "Confirm booking" }).click();
  await c.waitForURL("**/b/**", { timeout: 15000 }).catch(async (e) => {
    await c.screenshot({ path: SHOTS + "/fail-book.png", fullPage: true });
    throw e;
  });
  const manage = new URL(c.url()).pathname.split("/")[2];
  const [b] = await sql`select id, code from bookings where manage_token = ${manage}`;
  const mine = (type) => lines().filter((l) => l.type === type && l.bookingId === b.id);

  check(await until(() => mine("team_chat").some((l) => l.what === "booked" && /New booking: Strategy session with Lina Client/.test(l.text) && l.text.includes(`#${b.code}`))), "Slack gets the new booking");
  check(await until(() => mine("hubspot").some((l) => l.outcome === "SCHEDULED" && l.email === MAIL && !l.update)), "HubSpot gets a contact and a scheduled meeting");
  const hash = crypto.createHash("md5").update(MAIL).digest("hex");
  check(await until(() => mine("mailchimp").some((l) => l.hash === hash && l.listId === "a1b2c3d4e5" && l.tags.includes("Strategy session"))), "Mailchimp adds the client to the audience, tagged");

  await c.getByTestId("reschedule").click();
  await c.waitForURL("**/reschedule");
  // Tomorrow: late in the evening today has too few times left.
  await pickDay(c, 1);
  await c.locator("button:not([disabled]):visible", { hasText: /^\d{1,2}:\d{2}/ }).nth(1).click();
  await c.getByRole("button", { name: "Continue" }).click();
  await c.getByRole("button", { name: "Confirm new time" }).click();
  check(await until(() => mine("team_chat").some((l) => l.what === "rescheduled" && /Booking moved/.test(l.text))), "Slack hears the booking moved");
  check(await until(() => mine("hubspot").some((l) => l.outcome === "RESCHEDULED" && l.update)), "HubSpot updates the same meeting as rescheduled");

  await c.goto(`${BASE}/b/${manage}`);
  await c.getByTestId("cancel-booking").click();
  await c.getByRole("button", { name: "Yes, cancel" }).click();
  check(await until(() => mine("team_chat").some((l) => l.what === "cancelled" && /Booking cancelled/.test(l.text))), "Slack hears the booking was cancelled");
  check(await until(() => mine("hubspot").some((l) => l.outcome === "CANCELED" && l.update)), "HubSpot marks the meeting cancelled");
  check(mine("mailchimp").length === 2, "Mailchimp isn't touched on cancel");
  check((await sql`select count(*)::int n from booking_crm_records where booking_id = ${b.id}`)[0].n === 1, "one HubSpot meeting record for the booking");

  /* ---------- Free plan: apps stop, connections kept ---------- */
  await sql`update businesses set plan = 'free' where id = ${biz.id}`;
  const before = lines().length;
  const c2 = await cctx.newPage();
  await c2.goto(`${BASE}/${slug}/session`);
  await c2.locator("button", { hasText: /^\d{1,2}:\d{2}/ }).first().click();
  await c2.getByRole("button", { name: "Continue" }).click();
  await c2.getByLabel("Your name").fill("Free Client");
  await c2.getByLabel("WhatsApp number").fill("07400 123457");
  await c2.locator("#email").fill(`free.${stamp}@example.com`);
  await c2.getByRole("button", { name: "Confirm booking" }).click();
  await c2.waitForURL("**/b/**", { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 1500));
  check(!lines().slice(before).some((l) => ["team_chat", "hubspot", "mailchimp"].includes(l.type)), "on Free nothing is sent to the apps");

  /* ---------- Disconnect ---------- */
  await sql`update businesses set plan = 'starter' where id = ${biz.id}`;
  await o.goto(BASE + "/app/integrations");
  o.once("dialog", (d) => d.accept());
  await o.getByTestId("app-hubspot").getByRole("button", { name: "Disconnect" }).click();
  check(await until(async () => (await sql`select count(*)::int n from integration_connections where business_id = ${biz.id} and provider = 'hubspot'`)[0].n === 0), "HubSpot disconnected");

  await browser.close();
  await sql.end();
  console.log(errors.length ? `\n${errors.length} problem(s):\n- ${errors.join("\n- ")}` : "\nALL GOOD");
  process.exit(errors.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
