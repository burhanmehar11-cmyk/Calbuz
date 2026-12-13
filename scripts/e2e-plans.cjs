/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * Run with DATABASE_URL and BASE_URL pointing at a disposable, seeded local
 * database and server. Uses the demo account and leaves test bookings in it.
 */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const base = process.env.BASE_URL || "http://localhost:3000";
for (const value of [base, process.env.DATABASE_URL]) {
  assert(["127.0.0.1", "localhost"].includes(new URL(value).hostname), "Local tests only");
}
const postgres = require("postgres");
const sql = (postgres.default ?? postgres)(process.env.DATABASE_URL);
const button = (page, name) => page.getByRole("button", { name });
const visible = (page, text) => page.getByText(text).first().waitFor();

async function choose(page, index) {
  await page.locator('button[role="option"]:enabled').nth(1).click();
  await page.locator("button", { hasText: /^\d{1,2}:\d{2}/ }).nth(index).click();
  await button(page, "Continue").click();
}

async function run() {
  const [demo] = await sql`select id, plan from businesses where slug = 'glow-salon'`;
  const change = (plan) => sql`update businesses set plan = ${plan} where id = ${demo.id}`;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const owner = await browser.newPage();
  const client = await browser.newPage({ viewport: { width: 390, height: 840 } });
  const frame = async (path) => (await client.request.get(base + path, { headers: { "Sec-Fetch-Dest": "iframe" } })).status();
  const errors = [];
  for (const p of [owner, client]) {
    p.setDefaultTimeout(8000);
    p.on("pageerror", (e) => errors.push(e.message));
  }
  try {
    await change("free");
    await owner.goto(base + "/app");
    await owner.getByLabel("Email").fill("demo@calbuz.com");
    await owner.getByLabel("Password").fill("calbuz123");
    await button(owner, "Log in").click();
    await owner.waitForURL(base + "/app");
    for (const path of ["analytics", "settings/share", "settings/messages", "integrations", "settings/team", "queue", "bookings/new"]) {
      await owner.goto(base + "/app/" + path);
      await owner.getByRole("link", { name: /^View (Pro|Team) plan$/ }).first().waitFor();
      if (path === "settings/share") {
        await visible(owner, "Your booking link");
        assert.doesNotMatch(await owner.locator("body").innerText(), /<iframe/);
      }
    }
    assert.equal(await frame("/glow-salon"), 403);
    assert.equal((await client.request.get(base + "/glow-salon")).status(), 200);
    await owner.goto(base + "/app/services/new");
    assert(await button(owner, /Package/).isDisabled());
    await owner.locator("#name").fill("Invalid free service");
    await owner.locator('input[name=kind]').evaluate((input) => { input.value = "package"; });
    await button(owner, "Add service").click();
    await visible(owner, /Packages, deposits and video integrations require Pro/);
    console.log("Free locks, sharing, old iframe and forged submission passed");
    await change("starter");
    await owner.goto(base + "/app/settings/share");
    await visible(owner, "Show booking on your website");
    assert.equal(await frame("/glow-salon"), 200);
    await owner.goto(base + "/app/settings/team");
    await visible(owner, "View Team plan");
    await owner.goto(base + "/app/services/new");
    const name = "Lessons " + Date.now();
    await button(owner, /Package/).click();
    await owner.locator("#name").fill(name);
    await owner.locator("#sessionsCount").fill("2");
    await owner.locator("#price").fill("300");
    await button(owner, "Add service").click();
    await owner.waitForURL(base + "/app/services");
    const [service] = await sql`select * from services where name = ${name} and business_id = ${demo.id}`;
    assert.equal(service.sessions_count, 2);
    const path = "/glow-salon/" + service.slug;
    await client.goto(base + path);
    await choose(client, 0);
    await client.getByLabel("Your name").fill("Package Client");
    await client.getByLabel("WhatsApp number").fill("0301 1112222");
    await button(client, "Confirm booking").click();
    await visible(client, "Remaining sessions unlock");
    const root = client.url().split("?")[0];
    await client.goto(root + "?next=1");
    await visible(client, "Remaining sessions unlock");
    await owner.goto(base + "/app/bookings");
    const row = owner.locator("details").filter({ hasText: name }).first();
    await row.locator("summary").click();
    await row.getByRole("button", { name: /Paid in full|Payment received/ }).click();
    await row.getByText("Paid", { exact: true }).waitFor();
    await client.goto(root);
    await visible(client, "Book next session");
    console.log("Pro package creation, payment lock and confirmation passed");

    await change("free");
    assert.equal((await client.request.get(base + "/api/availability?b=glow-salon&s=" + service.slug)).status(), 404);
    assert.equal(await frame(path), 403);
    const other = await browser.newPage();
    other.setDefaultTimeout(8000);
    await Promise.all([client, other].map(async (page, i) => {
      await page.goto(root + "?next=1");
      await choose(page, i * 2);
      await visible(page, "No additional payment");
    }));
    await Promise.all([client, other].map((page) => button(page, "Confirm booking").click()));
    await Promise.all([client, other].map((page) => visible(page, /0 of 2 sessions left|No (paid )?sessions (are )?available/)));
    const rows = await sql`select * from bookings where service_id = ${service.id} order by code`;
    assert.equal(rows.length, 2);
    assert.equal(rows[1].client_id, rows[0].client_id);
    assert.equal(rows[1].package_root_id, rows[0].id);
    assert.equal(rows[1].amount_due_minor, 0);
    assert.equal(rows[1].payment_status, "none");
    await client.goto(base + "/b/" + rows[1].manage_token);
    await button(client, "Cancel booking").click();
    await button(client, "Yes, cancel").click();
    await visible(client, "1 of 2 sessions left");
    console.log("Downgrade, concurrent redemption, zero balance and cancellation passed");
    await change("business");
    await owner.goto(base + "/app/settings/team");
    await visible(owner, /of 5 active/);
    while (await owner.locator('input[name=name]').count()) {
      const count = await owner.getByRole("button", { name: "Pause" }).count();
      assert(count < 5);
      await owner.locator('input[name=name]').fill("Member " + count);
      await button(owner, "Add person").click();
      await visible(owner, (count + 1) + " of 5 active");
    }
    await visible(owner, "5 of 5 active");
    await owner.goto(base + "/app/bookings/new");
    await owner.getByLabel("Client name").waitFor();
    assert.deepEqual(errors, []);
    console.log("Team staff limit and front desk passed");
  } catch (error) {
    for (const p of [owner, client]) console.error(p.url(), (await p.locator("body").innerText()).slice(-650));
    throw error;
  } finally {
    await change(demo.plan);
    await browser.close();
  }
}
run().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => sql.end());
