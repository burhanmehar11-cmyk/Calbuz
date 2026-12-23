/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for: a Team plan given free for life, several brands under one login, a raised
 * staff limit, the full data export, members (personal links, members-only services, free bookings
 * per quarter, member discounts, the Members API) and sending from the business's own address.
 * Needs the mock server (INTEGRATIONS_MOCK=1, INTEGRATIONS_MOCK_FILE, ADMIN_EMAILS=demo@calbuz.com)
 * on a LOCAL database:
 *
 *   BASE_URL=http://localhost:3000 SERVER_LOG=... INTEGRATIONS_MOCK_FILE=... npm run test:e2e:partner
 */
require("dotenv/config");
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SERVER_LOG = process.env.SERVER_LOG;
const MOCK = process.env.INTEGRATIONS_MOCK_FILE;
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/partner";
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!SERVER_LOG || !MOCK) {
  console.error("Set SERVER_LOG and INTEGRATIONS_MOCK_FILE.");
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
const session = async (userId, method = "password", email = null) => {
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method, verified_email)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${userId}, now() + interval '1 day', ${method}, ${email})`;
  return token;
};

(async () => {
  const stamp = Date.now().toString(36);
  const [user] = await sql`insert into users (email, name) values (${`owner.partner.${stamp}@example.com`}, 'Margo Partner') returning id`;
  const token = await session(user.id);
  const slug = `e2e-partner-${stamp}`;
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days)
    values ('free', ${user.id}, ${slug}, 'Partner Live', 'UTC', 'US', 'USD', 'email', 0, 60, false, 30) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 540, 1020)`;

  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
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

  /* ---------- Team free for life, given by a CalBuz admin ---------- */
  const adminToken = await session((await sql`select id from users where email = 'demo@calbuz.com'`)[0].id, "google", "demo@calbuz.com");
  const actx = await browser.newContext({ viewport: { width: 1360, height: 950 } });
  await actx.addCookies([{ name: "calbuz_session", value: adminToken, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const a = await actx.newPage();
  watch(a, "admin");
  await a.goto(`${BASE}/admin/customers/${biz.id}?tab=plan`);
  await a.locator("select[name=plan]:visible").selectOption("business");
  check(await seen(a.getByTestId("lifetime-note")), "admin sees that the plan is free for life with no end date");
  await a.locator("input[name=reason]:visible").first().fill("Partner: lifetime Team");
  await a.getByRole("button", { name: "Save plan" }).click();
  check(await seen(a.getByText(/Access updated to Team/)), "admin gives Team");
  check((await sql`select plan from businesses where id = ${biz.id}`)[0].plan === "business", "workspace is on Team");
  await o.goto(`${BASE}/app/settings/billing`);
  check(await seen(o.getByTestId("plan-for-life")), "billing page says Team is free for life");
  check(!(await o.locator('[data-testid="plan-starter"], [data-testid="plan-pro"], [data-testid="plan-business"]').count()) && !(await o.getByTestId("billing-unavailable").count()), "no plans or checkout are offered on a plan given for life");
  await o.screenshot({ path: `${SHOTS}/01-billing.png`, fullPage: true });

  /* ---------- Staff limit raised by an admin ---------- */
  await a.goto(`${BASE}/admin/customers/${biz.id}?tab=plan`);
  await a.locator("#staff-limit").fill("8");
  await a.locator("#staff-limit-reason").fill("Partner needs more staff");
  await a.getByRole("button", { name: "Save staff limit" }).click();
  check(await seen(a.getByText("Staff limit is now 8.")), "admin raises the staff limit");
  await o.goto(`${BASE}/app/team`);
  check(await seen(o.getByText(/of 8 active/)), "team page shows the raised limit");

  /* ---------- Several brands under one login ---------- */
  await o.goto(`${BASE}/app/settings/brands`);
  check(await seen(o.getByTestId("brand-row")), "brands page lists the main workspace");
  const brandSlug = `e2e-brand-${stamp}`;
  await o.getByLabel("Brand name").fill("Partner Studio");
  await o.getByLabel("Booking link").fill(brandSlug);
  await o.getByRole("button", { name: "Add brand" }).click();
  await o.waitForURL("**/app/services/new?welcome=1", { timeout: 15000 });
  const [brand] = await sql`select * from businesses where slug = ${brandSlug}`;
  check(brand && brand.owner_id === user.id && brand.brand_of === biz.id, "the brand belongs to the same login and the main workspace");
  check(brand?.plan === "business", "the brand shares the main workspace's Team plan");
  await o.goto(`${BASE}/app/settings`);
  check((await o.locator("#name, input[name=name]").first().inputValue()) === "Partner Studio", "the app now shows the new brand");
  await o.goto(`${BASE}/app/settings/billing`);
  check(await seen(o.getByTestId("brand-plan")), "a brand's billing page points to the main workspace");
  await o.goto(`${BASE}/app/settings/brands`);
  await o.screenshot({ path: `${SHOTS}/02-brands.png`, fullPage: true });
  await o.getByRole("button", { name: "Switch to Partner Live" }).click();
  await o.waitForURL(`${BASE}/app`);
  await o.goto(`${BASE}/app/settings`);
  check((await o.locator("#name, input[name=name]").first().inputValue()) === "Partner Live", "switching back opens the main workspace");
  await o.getByRole("button", { name: "Account" }).click();
  check(await seen(o.getByTestId("brand-switcher").getByText("Partner Studio")), "account menu lists the brands");
  await o.keyboard.press("Escape");
  // Plan changes reach the brands.
  await a.goto(`${BASE}/admin/customers/${brand.id}?tab=plan`);
  await a.locator("select[name=plan]:visible").selectOption("starter");
  await a.locator("input[name=reason]:visible").first().fill("Should be refused");
  await a.getByRole("button", { name: "Save plan" }).click();
  check(await seen(a.getByText(/follows its plan/)), "a brand's plan can't be changed on its own");
  // Another login can't open someone else's brand.
  const [other] = await sql`insert into users (email, name) values (${`other.partner.${stamp}@example.com`}, 'Other') returning id`;
  await sql`insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode) values ('free', ${other.id}, ${`e2e-other-${stamp}`}, 'Other Biz', 'UTC', 'US', 'USD', 'email')`;
  const octx = await browser.newContext();
  await octx.addCookies([
    { name: "calbuz_session", value: await session(other.id), url: BASE, httpOnly: true, sameSite: "Lax" },
    { name: "calbuz_ws", value: brand.id, url: BASE, httpOnly: true, sameSite: "Lax" },
  ]);
  const op = await octx.newPage();
  await op.goto(`${BASE}/app/settings`);
  check((await op.locator("#name, input[name=name]").first().inputValue()) === "Other Biz", "a forged brand cookie opens only the person's own workspace");
  await octx.close();

  /* ---------- Data export ---------- */
  const exp = await o.request.get(`${BASE}/app/settings/export`);
  const body = exp.ok() ? await exp.json() : null;
  check(body?.business?.slug === slug && Array.isArray(body.bookings) && Array.isArray(body.members), "export downloads the workspace as JSON");
  check(!JSON.stringify(body ?? {}).includes("manageToken") && !JSON.stringify(body ?? {}).includes("apiKeyHash"), "export leaves secrets out");

  /* ---------- Members ---------- */
  const [intro] = await sql`insert into services (business_id, slug, name, kind, duration_minutes, price_minor, member_free_per_quarter, member_discount_percent)
    values (${biz.id}, 'intro', 'Introductory consultation', 'one_on_one', 30, 5000, 1, 20) returning id`;
  await sql`insert into services (business_id, slug, name, kind, duration_minutes, price_minor, members_only)
    values (${biz.id}, 'vip', 'Member clinic', 'one_on_one', 30, 0, true)`;
  // The owner can set the perks on the service form.
  await o.goto(`${BASE}/app/services/${intro.id}`);
  check(await seen(o.getByTestId("member-perks")), "service form has Member perks");
  check((await o.locator("input[name=memberFreePerQuarter]").inputValue()) === "1", "service form shows the free bookings per quarter");

  await o.goto(`${BASE}/app/members`);
  await o.getByTestId("add-member").getByLabel("Name").fill("Mia Member");
  await o.getByTestId("add-member").getByLabel("Email").fill(`mia.${stamp}@example.com`);
  await o.getByRole("button", { name: "Add member" }).click();
  check(await seen(o.getByTestId("member-row").filter({ hasText: "Mia Member" })), "owner adds a member");
  await o.screenshot({ path: `${SHOTS}/03-members.png`, fullPage: true });
  const [mia] = await sql`select * from members where business_id = ${biz.id} and email = ${`mia.${stamp}@example.com`}`;

  // The public page hides members-only services; the member's link shows them.
  const pub = await ctx.newPage();
  await pub.goto(`${BASE}/${slug}`);
  check(await seen(pub.getByText("Introductory consultation")), "public page lists the open service");
  check(!(await pub.getByText("Member clinic").count()), "public page hides the members-only service");
  const html = async (url) => (await fetch(url)).text();
  check(!(await html(`${BASE}/${slug}/vip`)).includes("Member clinic"), "members-only service is not bookable without a member link");
  await pub.goto(`${BASE}/${slug}/m/${mia.link_token}`);
  check(await seen(pub.getByTestId("member-home")), "member link opens the member's page");
  check(await seen(pub.getByText("Member clinic")), "member sees the members-only service");
  check(await seen(pub.getByTestId("member-home-price").filter({ hasText: /Free · 1 left/ })), "member sees one free consultation left this quarter");
  await pub.screenshot({ path: `${SHOTS}/04-member-home.png`, fullPage: true });

  const bookAsMember = async () => {
    await pub.goto(`${BASE}/${slug}/m/${mia.link_token}`);
    await pub.getByRole("link", { name: /Introductory consultation/ }).click();
    await pub.waitForURL(/\/intro\?m=/);
    await seen(pub.getByTestId("member-badge"));
    const time = pub.getByTestId("times").locator("button:not([disabled])").first();
    await time.waitFor({ timeout: 10000 });
    await time.click();
    const go = pub.getByRole("button", { name: "Continue" });
    if (await seen(go, 3000)) await go.click();
    await pub.getByLabel("Your name").waitFor();
    return pub.getByLabel("Email");
  };
  const email = await bookAsMember();
  check(await seen(pub.getByTestId("member-price").filter({ hasText: /Free for members/ })), "booking page shows the member's free price");
  check(await seen(pub.getByTestId("price-total").filter({ hasText: "Free for members" })), "price box shows the member's free price");
  check((await email.inputValue()) === mia.email && (await email.getAttribute("readonly")) !== null, "member email is filled in and fixed");
  await pub.screenshot({ path: `${SHOTS}/05-member-booking.png`, fullPage: true });
  await pub.getByRole("button", { name: "Confirm booking" }).click();
  await pub.waitForURL("**/b/**", { timeout: 15000 });
  let rows = await sql`select member_id, member_perk, amount_due_minor, discounted_total from bookings where business_id = ${biz.id} and member_id = ${mia.id} order by created_at`;
  check(rows.length === 1 && rows[0].member_perk === "free" && rows[0].amount_due_minor === 0, "first member booking is free");

  await bookAsMember();
  check(await seen(pub.getByTestId("member-price").filter({ hasText: /member price/ })), "after the free one, the booking page shows the member discount");
  check(await seen(pub.getByTestId("price-total").filter({ hasText: "$40" })), "price box shows the member's discounted price");
  await pub.getByRole("button", { name: "Confirm booking" }).click();
  await pub.waitForURL("**/b/**", { timeout: 15000 });
  rows = await sql`select member_perk, amount_due_minor, discounted_total from bookings where business_id = ${biz.id} and member_id = ${mia.id} order by created_at`;
  check(rows.length === 2 && rows[1].member_perk === "discount" && rows[1].discounted_total === 4000, "second member booking gets 20% off");

  // The same service booked without a member link costs the full price.
  const full = await (await fetch(`${BASE}/${slug}/intro`)).text();
  check(full.includes("$50<") && !full.includes("member price") && !full.includes("Free for members"), "the public page keeps the full price");

  // Turning a member off ends their perks.
  await o.goto(`${BASE}/app/members`);
  await o.getByTestId("member-row").filter({ hasText: "Mia Member" }).getByRole("button", { name: "Turn off" }).click();
  check(await until(async () => !(await sql`select active from members where id = ${mia.id}`)[0].active), "owner turns a member off");
  check(!(await html(`${BASE}/${slug}/m/${mia.link_token}`)).includes('data-testid="member-home"'), "a turned-off member's link stops working");

  /* ---------- Members API ---------- */
  await o.goto(`${BASE}/app/automations`);
  check(await seen(o.getByTestId("members-api")), "automations page documents the Members API");
  const keyForm = o.getByTestId("api-key");
  await keyForm.getByRole("button", { name: /Generate API key/ }).click();
  const key = await until(async () => (await keyForm.locator("code").filter({ hasText: /^cb_/ }).innerText().catch(() => "")) || null);
  check(!!key, "owner gets an API key");
  const call = (path, init = {}) => fetch(`${BASE}${path}`, { ...init, headers: { Authorization: `Bearer ${key}`, "content-type": "application/json", ...(init.headers || {}) } });
  check((await fetch(`${BASE}/api/v1/members`)).status === 401, "Members API needs the key");
  let r = await call("/api/v1/members", { method: "POST", body: JSON.stringify({ email: `Neo.${stamp}@Example.com`, name: "Neo Member", externalId: "shop-42" }) });
  const created = await r.json();
  check(r.status === 201 && created.member?.bookingUrl?.includes(`/${slug}/m/`) && created.member.email === `neo.${stamp}@example.com`, "API adds a member and returns their booking link");
  r = await call("/api/v1/members", { method: "POST", body: JSON.stringify({ email: `neo.${stamp}@example.com`, name: "Neo M." }) });
  const again = await r.json();
  check(r.status === 200 && again.member.id === created.member.id && again.member.bookingUrl === created.member.bookingUrl, "posting the same email updates the member and keeps their link");
  r = await call(`/api/v1/members?external_id=shop-42`);
  check((await r.json()).members?.[0]?.name === "Neo M.", "API finds a member by your own ID");
  r = await call(`/api/v1/members/${created.member.id}`, { method: "PATCH", body: JSON.stringify({ active: false }) });
  check(r.status === 200 && (await r.json()).member.active === false, "API turns a member off");
  check(!(await html(created.member.bookingUrl.replace(/^https?:\/\/[^/]+/, BASE))).includes('data-testid="member-home"'), "the link stops working when the API turns them off");
  r = await call("/api/v1/members", { method: "POST", body: JSON.stringify({ email: "bad", name: "" }) });
  check(r.status === 400, "API rejects bad input");
  r = await call(`/api/v1/members/${created.member.id}`, { method: "DELETE" });
  check(r.status === 204 && !(await sql`select id from members where id = ${created.member.id}`).length, "API removes a member");

  /* ---------- Plans: member links on Pro; Members API, own sender and brands on Team ---------- */
  const proKey = `cb_${crypto.randomBytes(24).toString("hex")}`;
  const [proUser] = await sql`insert into users (email, name) values (${`pro.partner.${stamp}@example.com`}, 'Pro Owner') returning id`;
  await sql`insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode, api_key_hash)
    values ('starter', ${proUser.id}, ${`e2e-pro-${stamp}`}, 'Pro Biz', 'UTC', 'US', 'USD', 'email', ${crypto.createHash("sha256").update(proKey).digest("hex")})`;
  r = await fetch(`${BASE}/api/v1/members`, { headers: { Authorization: `Bearer ${proKey}` } });
  check(r.status === 403 && (await r.json()).error === "team_plan_required", "Members API is on Team (Pro gets 403)");
  const pctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await pctx.addCookies([{ name: "calbuz_session", value: await session(proUser.id), url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const pp = await pctx.newPage();
  watch(pp, "pro owner");
  await pp.goto(`${BASE}/app/members`);
  check(await seen(pp.getByTestId("add-member")), "member links and perks are on Pro");
  await pp.goto(`${BASE}/app/settings/email`);
  check(await seen(pp.getByText("Available on Team.")) && !(await pp.getByTestId("sender-form").count()), "own sender address is on Team");
  await pp.goto(`${BASE}/app/settings/brands`);
  check(await seen(pp.getByText("Available on Team.")), "brands are on Team");
  const pexp = await pp.request.get(`${BASE}/app/settings/export`);
  check(pexp.ok() && (await pexp.json()).business?.name === "Pro Biz", "data export is on every plan");
  await pctx.close();

  /* ---------- Send from the business's own address ---------- */
  await o.goto(`${BASE}/app/settings/email`);
  await o.getByLabel("Sender name").fill("Partner Live");
  await o.getByLabel("Email address").fill("hello@gmail.com");
  await o.getByRole("button", { name: "Save sender" }).click();
  check(await seen(o.getByText(/Use an address at your own domain/)), "shared mailbox domains are refused");
  const domain = `partner-${stamp}.test`;
  await o.getByLabel("Email address").fill(`hello@${domain}`);
  await o.getByRole("button", { name: "Save sender" }).click();
  check(await seen(o.getByTestId("sender-dns")), "DNS records to add are shown");
  await o.getByRole("button", { name: "Check DNS records" }).click();
  check(await seen(o.getByText(/Not all records are found yet/)), "check says records are missing before they're added");
  fs.appendFileSync(MOCK, JSON.stringify({ type: "sender_verified", domain }) + "\n");
  await o.getByRole("button", { name: "Check DNS records" }).click();
  check(await seen(o.getByText(/Verified\. Client emails now come from/)), "check verifies once the records are found");
  check(!!(await sql`select sender_verified_at from businesses where id = ${biz.id}`)[0].sender_verified_at, "sender is verified");
  await o.screenshot({ path: `${SHOTS}/06-sender.png`, fullPage: true });
  // A booking email now goes out from the business's own address.
  await sql`update members set active = true where id = ${mia.id}`;
  const before = fs.readFileSync(SERVER_LOG, "utf8").length;
  await sql`update services set member_free_per_quarter = 5 where id = ${intro.id}`;
  await bookAsMember();
  await pub.getByRole("button", { name: "Confirm booking" }).click();
  await pub.waitForURL("**/b/**", { timeout: 15000 });
  const fromLine = await until(() => fs.readFileSync(SERVER_LOG, "utf8").slice(before).match(new RegExp(`\\[email-from\\] to=${mia.email.replace(/[.+]/g, "\\$&")} from=(.*)`)));
  check(fromLine && fromLine[1].includes(`hello@${domain}`) && fromLine[1].includes("Partner Live"), "client confirmation comes from the business's own address");

  await browser.close();
  await sql.end();
  if (errors.length) {
    console.log(`\n${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nALL GOOD");
})().catch(async (e) => {
  console.error(e);
  await sql.end().catch(() => {});
  process.exit(1);
});
