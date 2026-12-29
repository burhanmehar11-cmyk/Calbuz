/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for what happens after a booking (Pro): the business's own
 * thank-you page, with booking details. Also the Google tag and Meta Pixel
 * settings (what the tags send: e2e-private-links.cjs), and that Team sits in
 * the sidebar. Runs against a server on a LOCAL database:
 *
 *   npm run build && npm start > /tmp/server.log 2>&1
 *   BASE_URL=http://localhost:3000 npm run test:e2e:after-booking
 *
 * Screenshots go to ./e2e-shots/after-booking (or $SHOTS_DIR/after-booking).
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const openMenu = require("./open-menu.cjs");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/after-booking";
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

(async () => {
  const stamp = Date.now().toString(36);
  const OWNER = `owner.after.${stamp}@example.com`;
  const [user] = await sql`insert into users (email, name) values (${OWNER}, 'Owner After') returning id`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;

  /* ---------- A Pro studio open around the clock with one free service ---------- */
  const slug = `e2e-after-${stamp}`;
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days)
    values ('starter', ${user.id}, ${slug}, 'After Studio', 'UTC', 'GB', 'GBP', 'email', 0, 30, false, 30) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 0, 1440)`;
  const [svc] = await sql`
    insert into services (business_id, slug, name, kind, duration_minutes, price_minor, deposit_minor)
    values (${biz.id}, 'intro', 'Intro call', 'one_on_one', 30, 2500, 0) returning id`;

  const browser = await chromium.launch();
  const watch = (pg, who) => {
    pg.on("pageerror", (e) => errors.push(`${who} pageerror: ${e.message}`));
    pg.on("console", (m) => {
      if (m.type() === "error" && !/404|403|Failed to load resource/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
  };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, timezoneId: "UTC" });
  await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const o = await ctx.newPage();
  watch(o, "owner");

  /* ---------- Team lives in the sidebar, not in Settings ---------- */
  await o.goto(`${BASE}/app`);
  const menu = o.getByRole("navigation", { name: "Main" });
  const group = (name) => menu.getByRole("button", { name, exact: true });
  const isOpen = (name) => group(name).getAttribute("aria-expanded").then((v) => v === "true");
  await group("Booking setup").waitFor();
  check(JSON.stringify(await menu.getByRole("link").allInnerTexts()) === '["Today","Bookings","Calendar","Scheduling"]', "the daily pages are in sight, the rest in closed categories");
  await openMenu(o, "Money");
  check((await isOpen("Money")) && (await seen(menu.getByRole("link", { name: "Commission" }))), "a category opens");
  await openMenu(o, "Booking setup");
  await o.reload();
  // The menu comes closed until the server has read the cookie.
  check((await until(() => isOpen("Money"))) && (await isOpen("Booking setup")) && !(await isOpen("Clients")) && !(await isOpen("Grow")), "what was left open is remembered");
  await o.screenshot({ path: `${SHOTS}/menu.png` });
  const close = (name) => until(async () => { if (await isOpen(name)) await group(name).click(); await sleep(300); return !(await isOpen(name)); });
  await close("Money");
  await close("Booking setup");
  await o.reload();
  await group("Money").waitFor();
  await sleep(1500);
  check(!(await isOpen("Money")) && !(await isOpen("Booking setup")), "and so is what was closed");
  await o.goto(`${BASE}/app/integrations`);
  check(await seen(menu.locator('a[aria-current="page"]', { hasText: "Integrations" })), "the page you're on opens its category");
  check(await close("Grow"), "which can be closed too");
  await openMenu(o, "Clients");
  await menu.getByRole("link", { name: "All clients" }).click();
  await o.waitForURL("**/app/clients");
  check((await isOpen("Clients")) && !(await isOpen("Grow")), "and going elsewhere leaves it closed");
  await o.goto(`${BASE}/app`);
  await openMenu(o, "Booking setup");
  const teamLink = menu.getByRole("link", { name: "Team" });
  check(await seen(teamLink), "sidebar lists Team");
  await teamLink.first().click();
  await o.waitForURL("**/app/team");
  check(await seen(o.getByRole("heading", { name: "Team", level: 1 })), "Team opens as its own page");
  await o.goto(`${BASE}/app/settings`);
  await o.getByRole("link", { name: "Business" }).first().waitFor();
  check(!(await o.getByRole("link", { name: "Team", exact: true }).filter({ hasNot: o.locator("svg") }).count()), "Settings tabs no longer list Team");
  await o.goto(`${BASE}/app/settings/team`);
  check(new URL(o.url()).pathname === "/app/team", "the old Settings → Team address redirects");

  /* ---------- AI agents and automations have their own sidebar page ---------- */
  await o.goto(`${BASE}/app`);
  await openMenu(o, "Grow");
  const autoLink = o.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Automations" });
  check(await seen(autoLink), "sidebar lists Automations");
  await autoLink.first().click();
  await o.waitForURL("**/app/automations");
  const mcp = o.getByTestId("mcp-setup");
  check(await seen(mcp.getByText(/\/api\/mcp$/)), "Automations shows the MCP server URL");
  check(await seen(mcp.getByText(`/${slug}`, { exact: false })), "Automations shows the booking page to give the assistant");
  await o.getByTestId("api-key").getByRole("button", { name: "Generate API key" }).click();
  const key = await o.getByTestId("api-key").locator("code").filter({ hasText: /^cb_/ }).innerText().catch(() => "");
  const api = key ? await o.request.get(`${BASE}/api/v1/bookings`, { headers: { Authorization: `Bearer ${key}` } }) : null;
  check(api?.status() === 200, "an API key made in Automations reads the bookings API");
  check(await seen(o.getByTestId("webhooks")), "Zapier and Make webhooks are on Automations");
  await o.screenshot({ path: `${SHOTS}/00-automations.png`, fullPage: true });
  await o.goto(`${BASE}/app/settings/tools`);
  await o.getByTestId("analytics-settings").waitFor();
  check(!(await o.getByRole("heading", { name: "Bookings API" }).count()) && (await seen(o.getByRole("link", { name: "Open Automations →" }))), "Tools points to Automations instead");

  /* ---------- Owner sets a thank-you page on the service ---------- */
  await o.goto(`${BASE}/app/services/${svc.id}`);
  await o.locator("#redirectUrl").fill("http://thanks.example.com/done");
  await o.getByRole("button", { name: "Save changes" }).click();
  check(await seen(o.getByText(/full https:\/\/ web address/)), "a plain http address is refused");
  await o.locator("#redirectUrl").fill("https://thanks.example.com/done?src=cb");
  await o.getByRole("checkbox", { name: /Add booking details to the link/ }).check();
  await o.getByRole("button", { name: "Save changes" }).click();
  const saved = await until(async () => {
    const [s] = await sql`select redirect_url, redirect_with_details from services where id = ${svc.id}`;
    return s.redirect_url === "https://thanks.example.com/done?src=cb" && s.redirect_with_details ? s : null;
  });
  check(!!saved, "redirect address and details switch saved");

  /* ---------- Owner adds a Google tag ---------- */
  await o.goto(`${BASE}/app/settings/tools`);
  const ga = o.getByTestId("analytics-settings");
  await ga.getByLabel("Google tag ID").fill("UA-1234-1");
  await ga.getByRole("button", { name: "Save tag" }).click();
  check(await seen(ga.getByText(/starts with G- or AW-/)), "an old Universal Analytics ID is refused");
  await ga.getByLabel("Google tag ID").fill(" g-test12345 ");
  await ga.getByRole("button", { name: "Save tag" }).click();
  const tagged = await until(async () => (await sql`select ga_measurement_id from businesses where id = ${biz.id}`)[0].ga_measurement_id === "G-TEST12345");
  check(tagged, "Google tag saved in upper case");
  const px = o.getByTestId("pixel-settings");
  await px.getByLabel("Meta Pixel ID").fill("fbq('init')");
  await px.getByRole("button", { name: "Save pixel" }).click();
  check(await seen(px.getByText(/Enter your Meta Pixel ID/)), "a pasted snippet instead of a pixel ID is refused");
  await px.getByLabel("Meta Pixel ID").fill(" 1234 5678 9012 345 ");
  await px.getByRole("button", { name: "Save pixel" }).click();
  check(
    await until(async () => (await sql`select meta_pixel_id from businesses where id = ${biz.id}`)[0].meta_pixel_id === "123456789012345"),
    "Meta Pixel ID saved without spaces",
  );
  await o.screenshot({ path: `${SHOTS}/01-tools.png`, fullPage: true });

  /* ---------- A client books: the tags on the booking page, then the thank-you page ---------- */
  async function client() {
    const cctx = await browser.newContext({ ...devices["iPhone 13"], timezoneId: "UTC" });
    const tags = [];
    await cctx.route("https://www.googletagmanager.com/**", (r) => {
      tags.push(r.request().url());
      return r.fulfill({ contentType: "text/javascript", body: "/* gtag stub */" });
    });
    await cctx.route("https://connect.facebook.net/**", (r) => {
      tags.push(r.request().url());
      return r.fulfill({ contentType: "text/javascript", body: "/* fbevents stub */" });
    });
    await cctx.route("https://thanks.example.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<h1>Thanks!</h1>" }));
    const c = await cctx.newPage();
    watch(c, "client");
    return { c, tags, close: () => cctx.close() };
  }
  async function book(c, name, mail) {
    await c.goto(`${BASE}/${slug}/intro`);
    const slotBtn = c.locator("button", { hasText: /^\d{1,2}:\d{2}/ }).first();
    await slotBtn.waitFor();
    await slotBtn.click();
    await c.getByRole("button", { name: "Continue" }).click();
    await c.getByLabel("Your name").fill(name);
    await c.locator("#email").fill(mail);
    const [google, meta] = await c.evaluate(() => [window.dataLayer, window.fbq?.queue].map((q) => (q || []).map((a) => Array.from(a).map(String))));
    await c.getByRole("button", { name: "Confirm booking" }).click();
    await c.waitForURL("**/b/**", { timeout: 15000 });
    return { manage: new URL(c.url()).pathname.split("/")[2], google, meta };
  }

  // No online payment is set up, so the price is paid at the visit and the client may leave.
  const one = await client();
  const MAIL = `client.after.${stamp}@example.com`;
  const { manage, google, meta } = await book(one.c, "Ada After", MAIL);
  check(await seen(one.c.getByTestId("redirect-note")), "confirmation shows the redirect note");
  check(google.some((e) => e[0] === "config" && e[1] === "G-TEST12345"), "the booking page configures the business's tag");
  check(one.tags.some((u) => u.includes("id=G-TEST12345")), "gtag.js loads with the business's ID");
  check(meta.some((e) => e[0] === "init" && e[1] === "123456789012345") && meta.some((e) => e[0] === "track" && e[1] === "PageView"), "the Meta Pixel starts with the business's ID");
  await one.c.screenshot({ path: `${SHOTS}/02-confirmation.png` });
  await one.c.waitForURL("https://thanks.example.com/**", { timeout: 10000 }).catch(() => {});
  const landed = new URL(one.c.url());
  const [row] = await sql`select code, start_at from bookings where manage_token = ${manage}`;
  check(landed.hostname === "thanks.example.com" && landed.searchParams.get("src") === "cb", "the client lands on the thank-you page, its own query kept");
  check(
    landed.searchParams.get("booking_code") === String(row.code) &&
      landed.searchParams.get("start") === row.start_at.toISOString() &&
      landed.searchParams.get("service") === "Intro call" &&
      landed.searchParams.get("name") === "Ada After" &&
      landed.searchParams.get("email") === MAIL,
    "booking details are added to the link",
  );
  // Going back to the booking page later: no redirect.
  await one.c.goto(`${BASE}/b/${manage}`);
  await one.c.getByText(/Your booking/).first().waitFor();
  check(!(await one.c.getByTestId("redirect-note").count()), "opening the booking later stays there");
  await one.close();

  /* ---------- On Free the tag and redirect are off, but kept ---------- */
  await sql`update businesses set plan = 'free' where id = ${biz.id}`;
  const two = await client();
  await book(two.c, "Bo Free", `free.after.${stamp}@example.com`);
  await sleep(1500);
  check(!(await two.c.getByTestId("redirect-note").count()) && !two.tags.length, "Free plan: no redirect and no Google tag");
  check(new URL(two.c.url()).pathname.startsWith("/b/"), "Free plan: the client stays on the confirmation");
  await two.close();
  const [kept] = await sql`select redirect_url from services where id = ${svc.id}`;
  check(!!kept.redirect_url, "the saved address is kept for when Pro returns");

  await browser.close();
  await sql.end();
  if (errors.length) {
    console.log(`\n${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nALL GOOD");
})().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
