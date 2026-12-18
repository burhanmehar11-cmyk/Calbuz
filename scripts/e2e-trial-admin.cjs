/* eslint-disable @typescript-eslint/no-require-imports -- local Playwright test */
// Run against a disposable seeded local database with ADMIN_EMAILS=demo@calbuz.com and CALBUZ_TEST_IP=1.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { chromium } = require("playwright");
const BASE = process.env.BASE_URL || "http://localhost:3000";
for (const url of [BASE, process.env.DATABASE_URL]) assert(["localhost", "127.0.0.1"].includes(new URL(url).hostname));
const postgres = require("postgres");
const sql = (postgres.default ?? postgres)(process.env.DATABASE_URL);
const id = Date.now();
const ip = "203.0.113." + ((id % 250) + 1);
const account = (n) => "trial" + id + "-" + n + "@example.com";
const password = "testing-only-123";
const data = async (n) =>
  (
    await sql`select b.id,b.plan,b.trial_ends_at,u.signup_source,u.id as uid from businesses b join users u on u.id=b.owner_id where u.email=${account(n)}`
  )[0];
const visible = (locator) => locator.first().waitFor({ timeout: 6000 });
const click = async (p, name) => p.getByRole("button", { name }).first().click();
async function openTrial(p, fromBanner = false) {
  await p.goto(BASE + "/?utm_source=producthunt");
  const section = fromBanner ? p.getByRole("form", { name: "Pro trial offer" }) : p.getByRole("main");
  await click(section, "Try Pro free for 1 month");
  await p.waitForURL("**/login?next=*");
  await visible(p.getByText("Your free month of Pro"));
  const google = p.locator('a[href^="/api/auth/google/start"]');
  if (await google.count()) assert.match(await google.getAttribute("href"), /trial%3Dpro/);
}
async function signup(p, n, trial) {
  if (trial) {
    await openTrial(p, true);
    await p.getByRole("link", { name: "Create an account" }).click();
    await p.waitForURL("**/signup?next=*");
  } else await p.goto(BASE + "/signup");
  await p.getByLabel("Your name").fill("Test Customer");
  await p.getByLabel("Email").fill(account(n));
  await p.getByLabel("Password").fill(password);
  await click(p, /Create account/);
  await p.waitForURL("**/onboarding");
  await visible(p.getByText(/free month of Pro starts when you finish/));
  await p.locator("#country").selectOption("US");
  await p.getByLabel("Business name").fill("Test " + id + " " + n);
  await click(p, "Create my booking page");
  await p.waitForURL("**/app/services/new?welcome=1");
  const row = await data(n);
  // Every new workspace gets a free month of Pro, with or without the trial button.
  assert.equal(row.plan, "free");
  assert(row.trial_ends_at, "new workspace starts a Pro trial");
  assert(Math.abs(row.trial_ends_at - Date.now() - 30 * 86400000) < 60000, "the trial lasts 30 days");
  if (trial) assert.equal(row.signup_source, "producthunt");
  console.log("ok signup", trial ? "trial with attribution" : "ordinary signup also gets a 30-day Pro trial");
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const page = async () => {
    const p = await browser.newPage({ extraHTTPHeaders: { "x-forwarded-for": ip } });
    p.setDefaultTimeout(9000);
    return p;
  };
  let p = await page();
  try {
    await signup(p, 1, true);
    assert.equal((await p.request.get(BASE + "/admin/reports/export")).status(), 404);
    await p.close();
    p = await page();
    await signup(p, 2, false);
    await p.goto(BASE + "/app/settings");
    await p.waitForLoadState("networkidle");
    const upload = p.locator("input[name=logo]");
    await upload.setInputFiles({ name: "broken.png", mimeType: "image/png", buffer: Buffer.from("bad image") });
    await click(p, "Save logo");
    await visible(p.getByText(/Could not read that image/));
    const [workspace] = await sql`select slug from businesses where id=${(await data(2)).id}`;
    let previous;
    for (const background of ["#ce12aa", "#224499"]) {
      const buffer = await require("sharp")({ create: { width: 480, height: 240, channels: 3, background } })
        .png()
        .toBuffer();
      await upload.setInputFiles({ name: "test.png", mimeType: "image/png", buffer });
      await visible(p.getByAltText("Logo preview"));
      await click(p, "Save logo");
      await visible(p.getByText("Logo saved."));
      await p.goto(BASE + "/" + workspace.slug);
      const logo = p.locator('img[src^="/api/logos/"]').first();
      await visible(logo);
      const src = await logo.getAttribute("src");
      assert.notEqual(src, previous);
      const r = await p.request.get(BASE + src);
      const meta = await require("sharp")(await r.body()).metadata();
      assert.equal(meta.format, "webp");
      assert.equal(meta.width, 320);
      assert.equal(meta.height, 160);
      if (previous) assert.equal((await p.request.get(BASE + previous)).status(), 404);
      previous = src;
      await p.goto(BASE + "/app/settings");
      await p.waitForLoadState("networkidle");
    }
    await click(p, "Remove logo");
    await click(p, "Confirm removal");
    await visible(p.getByText("Logo removed."));
    assert.equal((await p.request.get(BASE + previous)).status(), 404);
    console.log("ok Free logo format validation, upload, replace and remove");
    await p.close();
    p = await page();
    await openTrial(p);
    await p.getByLabel("Email").fill(account(2));
    await p.getByLabel("Password").fill(password);
    await click(p, "Log in and try Pro");
    await p.waitForURL("**/app/settings/billing");
    const before = await data(2);
    assert(before.trial_ends_at);
    await p.goto(BASE + "/pricing");
    await click(p, "Try Pro free for 1 month");
    await p.waitForURL("**/app/settings/billing");
    assert.equal(+(await data(2)).trial_ends_at, +before.trial_ends_at);
    console.log("ok existing account trial and repeat protection");
    await p.close();
    const token = crypto.randomBytes(32).toString("base64url");
    await sql`insert into sessions (id,user_id,expires_at,auth_method,verified_email)
     select ${crypto.createHash("sha256").update(token).digest("hex")},id,now()+interval '1 hour','google',email from users where email='demo@calbuz.com'`;
    p = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    p.setDefaultTimeout(8000);
    await p.context().addCookies([{ name: "calbuz_session", value: token, url: BASE }]);
    await p.goto(BASE + "/admin/activity");
    async function nav(slug) {
      await p
        .getByRole("navigation", { name: "Admin" })
        .locator('a[href="/admin/' + slug + '"]')
        .first()
        .click();
      await p.waitForURL("**/admin/" + slug);
      await visible(p.locator("h1"));
      if (process.env.SHOTS_DIR) await p.screenshot({ path: process.env.SHOTS_DIR + "/" + slug + ".png" });
    }
    await nav("networks");
    const row = p.getByRole("row").filter({ hasText: ip });
    await visible(row.getByText(account(1)));
    await visible(row.getByText(account(2)));
    await row.getByText(account(1)).click();
    await visible(p.getByText("producthunt"));
    console.log("ok shared IP, email and signup source");
    await nav("reports");
    await visible(p.getByText("producthunt"));
    for (const table of ["sources", "daily"]) {
      const r = await p.request.get(BASE + "/admin/reports/export?range=today&table=" + table);
      assert.equal(r.status(), 200);
      assert.match(await r.text(), table === "sources" ? /producthunt/ : /Pro trials started/);
    }
    console.log("ok reports and protected CSV files");
    await nav("plans");
    await p.getByLabel("Find workspace").fill(account(1));
    await p.getByLabel("Find workspace").press("Enter");
    await p.waitForURL("**/admin/customers/*?tab=plan");
    assert(!p.url().includes("example.com"));
    await p.locator("select[name=plan]:visible").selectOption("business");
    await p.locator("input[name=reason]:visible").fill("Local test grant");
    await p.getByRole("button", { name: "Save plan" }).click();
    await visible(p.getByText(/Access updated to Team/));
    const updated = await data(1);
    assert.equal(updated.plan, "business");
    assert(updated.trial_ends_at <= new Date());
    assert.equal(
      (await sql`select id from activity_events where business_id=${updated.id} and key='staff.plan_changed'`).length,
      1,
    );
    console.log("ok manual plan change, trial end and staff audit");
    await nav("settings");
    const threshold = p.locator("input[name=sharedThreshold]");
    for (const n of [3, 2]) {
      await threshold.fill(String(n));
      await click(p, "Save network settings");
      await p.waitForLoadState("networkidle");
      await visible(p.getByText("Network settings saved."));
      assert.equal((await sql`select shared_threshold from console_settings where id=1`)[0].shared_threshold, n);
      await p.reload();
    }
    await sql`update users set google_id=${"local-test-" + id} where id=${updated.uid}`;
    for (const role of ["analyst", "revoke"]) {
      await p.getByLabel("Staff account email").fill(account(1));
      await p.locator("select[name=role]").selectOption(role);
      await p.getByRole("checkbox").check();
      await click(p, "Update staff access");
      await visible(p.getByText(role === "analyst" ? "Staff role saved." : "Staff access revoked."));
    }
    console.log("ok settings, staff grant and revoke");
  } catch (e) {
    console.error(p.url(), (await p.locator("body").innerText()).slice(-950));
    throw e;
  } finally {
    await browser.close();
    await sql.end();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
