/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/** Run with a local migrated database, INTEGRATIONS_MOCK=1 and WHATSAPP_MOCK=1 on the server. */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { chromium } = require("playwright");
const pickDay = require("./pick-day.cjs");
const base = process.env.BASE_URL;
for (const value of [base, process.env.DATABASE_URL]) {
  assert(["127.0.0.1", "localhost"].includes(new URL(value).hostname), "Local tests only");
}
const postgres = require("postgres");
const sql = (postgres.default ?? postgres)(process.env.DATABASE_URL);
const button = (p, name) => p.getByRole("button", { name, exact: true });
const visible = (p, text) => p.getByText(text).first().waitFor();
async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const o = await browser.newPage();
  const c = await browser.newPage({ viewport: { width: 390, height: 840 } });
  const errors = [];
  for (const p of [o, c]) {
    p.setDefaultTimeout(8000);
    p.on("pageerror", (e) => errors.push(e.message));
  }
  const slug = "growth-" + Date.now();
  try {
    const [user] =
      await sql`insert into users (email,name) values (${slug + "@example.com"},'Test Owner') returning id`;
    const [b] =
      await sql`insert into businesses (plan, owner_id, slug, name, timezone, country, currency, friday_break_enabled, booking_window_days, reminder_credits)
      values ('free', ${user.id}, ${slug}, 'Test Practice', 'UTC', 'PK', 'PKR', false, 45, 2) returning id`;
    for (let day = 0; day < 7; day++)
      await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${b.id},${day},480,1080)`;
    const token = crypto.randomBytes(32).toString("base64url");
    await sql`insert into sessions (id,user_id,expires_at,auth_method) values (${crypto.createHash("sha256").update(token).digest("hex")},${user.id},now()+interval '1 day','password')`;
    await o.context().addCookies([{ name: "calbuz_session", value: token, url: base }]);
    await o.goto(base + "/api/integrations/google/start");
    assert.match(o.url(), /connected=google/);
    await o.goto(base + "/api/integrations/outlook/start");
    assert.match(o.url(), /error=calendar_limit/);
    await o.goto(base + "/api/integrations/zoom/start");
    assert.match(o.url(), /billing/);
    console.log("Free calendar limit and Zoom lock passed");
    await o.goto(base + "/app/services");
    await o.getByText(/Import from Calendly/).click();
    await o
      .getByLabel("Service file")
      .setInputFiles({
        name: "services.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("name,duration,description\nCoaching,45,Try it\nCoaching,45,Try it"),
      });
    await button(o, "Import as hidden services").click();
    await visible(o, /Imported 1 hidden service/);
    const [draft] = await sql`select active from services where business_id=${b.id}`;
    assert.equal(draft.active, false);
    await o.goto(base + "/app/settings/billing");
    await button(o, "Start free trial").click();
    await visible(o, /Pro trial active/);
    const [trial] =
      await sql`select plan, extract(epoch from (trial_ends_at-now())) as duration from businesses where id=${b.id}`;
    assert.equal(trial.plan, "free");
    assert(Math.abs(Number(trial.duration) - 30 * 86400) < 30);
    await o.goto(base + "/app/settings/tools");
    await o.locator("input[name=enabled]").check();
    await button(o, "Save").click();
    await visible(o, "Saved.");
    await o.goto(base + "/app/automations");
    await button(o, "Generate API key").click();
    const key = await o.locator("code").filter({ hasText: /^cb_/ }).innerText();
    const api = async () => c.request.get(base + "/api/v1/bookings", { headers: { Authorization: "Bearer " + key } });
    assert.equal((await api()).status(), 200);
    console.log("Draft import, duplicate filtering, trial and API key passed");
    await o.goto(base + "/app/services/new");
    await o.locator("#name").fill("Lessons");
    await o.locator("#price").fill("100");
    await o.locator("input[name=allowRecurring]").check();
    await o.getByText("Discount code", { exact: true }).click();
    await o.locator("input[name=couponCode]").fill("LEARN20");
    await o.locator("input[name=couponPercent]").fill("20");
    await o.getByText("More options", { exact: false }).first().click();
    await o.locator("#locationKind").selectOption("google_meet");
    await button(o, "Add service").click();
    await o.waitForURL(base + "/app/services");
    await c.goto(base + "/" + slug + "/lessons");
    assert(!(await c.content()).includes("LEARN20"));
    await pickDay(c, 2);
    await c
      .locator("button", { hasText: /^\d{1,2}:\d{2}/ })
      .first()
      .click();
    await button(c, "Continue").click();
    await c.getByLabel("Your name").fill("Test Client");
    await c.getByLabel("WhatsApp number").fill("0301 1112222");
    await c.locator("input[name=reminderConsent]").check();
    await c.locator("select[name=count]").selectOption("2");
    await c.locator("#coupon").fill("learn20");
    await button(c, "Apply").click();
    await visible(c, "Discount applied");
    await button(c, "Confirm booking").click();
    await visible(c, "Your weekly appointments");
    const { bookings } = await (await api()).json();
    assert.equal(bookings.length, 2);
    assert(!JSON.stringify(bookings).includes("Test Client"));
    for (let i = 0; i < 30; i++) {
      const visits = await sql`select * from bookings where business_id=${b.id}`;
      assert(
        visits.every(
          (v) => v.series_id && v.discounted_total === 8000 && v.amount_due_minor === 8000 && v.reminder_consent,
        ),
      );
      if (visits.every((v) => v.meeting_url)) break;
      assert(i < 29, "Missing Google Meet links");
      await c.waitForTimeout(250);
    }
    assert.equal(
      (await sql`select id from message_jobs where business_id=${b.id} and kind='appointment_reminder'`).length,
      2,
    );
    if (process.env.CRON_SECRET) {
      await sql`update businesses set reminder_credits=1 where id=${b.id}`;
      await sql`update message_jobs set due_at=now() where business_id=${b.id}`;
      const dispatch = await c.request.get(base + "/api/cron/messages", {
        headers: { Authorization: "Bearer " + process.env.CRON_SECRET },
      });
      assert.equal(dispatch.status(), 200);
      const jobs = await sql`select status from message_jobs where business_id=${b.id} order by status::text`;
      assert.deepEqual(
        jobs.map((j) => j.status),
        ["sent", "skipped"],
      );
      assert.equal((await sql`select reminder_credits from businesses where id=${b.id}`)[0].reminder_credits, 0);
      console.log("Reminder credit limit passed");
    }
    console.log("Weekly booking, discounts, automatic Meet and reminder consent passed");
    await sql`update businesses set trial_ends_at=now()-interval '1 minute' where id=${b.id}`;
    assert.equal((await api()).status(), 401);
    await o.goto(base + "/app/settings/billing");
    await visible(o, "Your Pro trial has ended");
    await o.goto(base + "/app/analytics");
    await visible(o, "View Pro plan");
    await sql`update businesses set plan='business' where id=${b.id}`;
    await sql`insert into staff (business_id,name) values (${b.id},'Staff A'),(${b.id},'Staff B')`;
    await o.goto(base + "/app/team");
    await o.locator("select[name=rotation]").selectOption("rotate");
    await button(o, "Save assignment").click();
    for (let i = 0; !(await sql`select round_robin from businesses where id=${b.id}`)[0].round_robin; i++) {
      assert(i < 30, "Round robin isn't saved");
      await o.waitForTimeout(100);
    }
    await c.goto(base + "/" + slug + "/lessons");
    await pickDay(c, 3);
    await c
      .locator("button", { hasText: /^\d{1,2}:\d{2}/ })
      .first()
      .click();
    await button(c, "Continue").click();
    await c.getByLabel("Your name").fill("Team Client");
    await c.getByLabel("WhatsApp number").fill("0301 1112224");
    await c.locator("select[name=count]").selectOption("2");
    await button(c, "Confirm booking").click();
    await visible(c, "Your weekly appointments");
    const assigned =
      await sql`select distinct staff_id from bookings where business_id=${b.id} and staff_id is not null`;
    assert.equal(assigned.length, 2);
    console.log("Round robin passed");
    await button(o, "Update access").click();
    await visible(o, "One-time invitation");
    const code = await o.locator("form code").innerText();
    await o.goto(base + "/m/staff");
    await o.getByLabel("Invitation code").fill(code);
    await button(o, "Join schedule").click();
    await visible(o, "Next seven days");
    await sql`update businesses set plan='free' where id=${b.id}`;
    await o.reload();
    await visible(o, "Join a staff schedule");
    assert.deepEqual(errors, []);
    console.log("Trial expiry, staff access and downgrade passed");
  } catch (error) {
    for (const page of [o, c]) console.error(page.url(), (await page.locator("body").innerText()).slice(-450));
    throw error;
  } finally {
    await browser.close();
  }
}
run()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
