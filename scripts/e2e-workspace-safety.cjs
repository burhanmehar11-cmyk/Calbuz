/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
// Use a local test database and server, with ADMIN_EMAILS=demo@calbuz.com.
// Use a local SMTP sink to inspect the security alerts.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { chromium } = require("playwright");
const postgres = require("postgres");
const base = new URL(process.env.BASE_URL || "http://127.0.0.1:3000");
const db = new URL(process.env.DATABASE_URL);
for (const url of [base, db]) assert(["127.0.0.1", "localhost"].includes(url.hostname), "Local tests only");
const sql = (postgres.default ?? postgres)(db.href, { max: 1 });
const slug = "safety-" + crypto.randomBytes(6).toString("hex");
const email = slug + "@example.com";
const password = crypto.randomBytes(16).toString("hex");

async function run(browser) {
  const page = await browser.newPage({ baseURL: base.origin });
  page.setDefaultTimeout(10000);
  await page.goto("/signup", { waitUntil: "networkidle" });
  await page.fill("#name", "Verify your account");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/onboarding");
  await page.getByLabel("Business name", { exact: true }).fill("QA Studio");
  await page.selectOption("#country", "US");
  await page.fill("#slug", "adobe-documents");
  const create = page.getByRole("button", { name: "Create my booking page" });
  await create.click();
  await page.getByText(/Remove third-party branding/).waitFor();
  const [user] = await sql`select id from users where email = ${email}`;
  assert.equal((await sql`select id from businesses where owner_id = ${user.id}`).length, 0);
  await page.fill("#slug", slug);
  await create.click();
  await page.waitForURL("**/app/services/new*");
  await page.goto("/app/settings", { waitUntil: "networkidle" });
  await page.fill("#name", "Important shared document");
  await page.getByRole("button", { name: "Save settings" }).click();
  await page.getByText(/Remove third-party branding/).waitFor();
  const [biz] = await sql`select * from businesses where slug = ${slug}`;
  assert.equal(biz.name, "QA Studio");
  const events = await sql`select result from activity_events where actor_id = ${user.id} and key = 'security.identity_flagged' order by occurred_at`;
  assert.deepEqual(events.map(row => row.result), ["pending", "denied", "denied"]);
  console.log("Signup flagged, impersonation link blocked, edit blocked, audit entries verified");

  // Seed an isolated platform owner session in this test database.
  const token = crypto.randomBytes(32).toString("hex");
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  await sql`insert into users (email, name) values ('demo@calbuz.com', 'Test admin') on conflict (email) do nothing`;
  await sql`insert into sessions(id,user_id,auth_method,verified_email,expires_at)
    select ${hash},id,'google',email,now()+interval '5 minutes' from users where email='demo@calbuz.com'`;
  const admin = await browser.newPage({ baseURL: base.origin });
  admin.setDefaultTimeout(10000);
  await admin.context().addCookies([{ name: "calbuz_session", value: token, url: base.origin }]);
  try {
    await admin.goto("/admin/customers/" + biz.id, { waitUntil: "networkidle" });
    for (const action of ["Suspend", "Restore"]) {
      await admin.locator("summary").filter({ hasText: action + " workspace" }).click();
      await admin.locator("[name=reason]").fill("Local moderation test");
      await admin.locator("[name=confirm]").check();
      await admin.getByRole("button", { name: action + " workspace" }).click();
      const suspended = action === "Suspend";
      await admin.locator("summary").filter({ hasText: (suspended ? "Restore" : "Suspend") + " workspace" }).waitFor();
      const [state] = await sql`select suspended_at,trial_ends_at from businesses where id = ${biz.id}`;
      assert.equal(!!state.suspended_at, suspended);
      assert(state.trial_ends_at && state.trial_ends_at <= new Date());
      assert.equal((await sql`select id from sessions where user_id = ${user.id}`).length, 0);
      const html = await (await fetch(new URL("/" + slug, base))).text();
      assert.equal(html.includes("QA Studio"), !suspended);
      if (suspended) {
        await page.goto("/app/settings", { waitUntil: "networkidle" });
        await page.waitForURL("**/login*");
        await page.fill("#email", email);
        await page.fill("#password", password);
        await page.getByRole("button", { name: "Log in", exact: true }).click();
        await page.getByText(/workspace is suspended/i).waitFor();
      }
      console.log(action, "verified against the database and public page");
    }
  } finally {
    await sql`delete from sessions where id = ${hash}`;
  }
}
chromium.launch({ executablePath: process.env.CHROMIUM_PATH }).then(async browser => {
  try { await run(browser); } finally { await browser.close(); }
}).catch(error => { console.error(error); process.exitCode = 1; }).finally(() => sql.end());
