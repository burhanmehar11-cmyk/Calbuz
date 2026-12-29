/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for copies of booking emails, against a running server on a LOCAL database. Emails are read from its log.
 *
 *   npm run build
 *   npm start > /tmp/server.log 2>&1
 *   SERVER_LOG=/tmp/server.log BASE_URL=http://localhost:3000 npm run test:e2e:copies
 *
 * Screenshots go to ./e2e-shots/copies (or $SHOTS_DIR/copies).
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SERVER_LOG = process.env.SERVER_LOG;
const SHOTS = `${process.env.SHOTS_DIR || "e2e-shots"}/copies`;
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!SERVER_LOG) {
  console.error("Set SERVER_LOG.");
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
/** Every logged email to this address, oldest first. */
const mails = (to) =>
  fs
    .readFileSync(SERVER_LOG, "utf8")
    .split("[email] to=")
    .slice(1)
    .filter((m) => m.startsWith(`${to} `))
    .map((m) => ({ subject: (m.match(/subject="([^"]*)"/) || [])[1], text: m.slice(0, 2500) }));
const link = (m, part) => (m.text.match(/https?:\/\/\S+/g) || []).find((u) => u.includes(part));

(async () => {
  const stamp = Date.now().toString(36);
  const mail = (name) => `${name.toLowerCase()}.${stamp}@example.com`;
  const at = (days, hour) => new Date(`${new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)}T${String(hour).padStart(2, "0")}:00:00.000Z`);

  async function business(name, plan) {
    const [user] = await sql`insert into users (email, name) values (${mail(`owner-${name}`)}, 'Owen Owner') returning id`;
    const slug = `e2e-copies-${name}-${stamp}`;
    const [b] = await sql`
      insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days)
      values (${plan}, ${user.id}, ${slug}, 'Corner Studio', 'UTC', 'GB', 'GBP', 'email', 0, 60, false, 45) returning id`;
    for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${b.id}, ${d}, 0, 1440)`;
    const service = async (path, title, more = {}) => {
      const row = { business_id: b.id, slug: path, name: title, kind: "one_on_one", capacity: 1, duration_minutes: 60, price_minor: 0, deposit_minor: 0, ...more };
      return (await sql`insert into services ${sql(row)} returning id`)[0].id;
    };
    const copy = async (who) => (await sql`select * from booking_copies where business_id = ${b.id} and email = ${mail(who)}`)[0];
    return { id: b.id, slug, owner: user.id, ownerMail: mail(`owner-${name}`), service, copy };
  }

  const browser = await chromium.launch();
  const watch = (page, who) => {
    page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => errors.push(`${who} pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
    page.on("dialog", (d) => d.accept());
    return page;
  };
  const visitor = async (who) => watch(await (await browser.newContext({ timezoneId: "UTC", ...devices["iPhone 13"] })).newPage(), who);
  async function signedIn(userId) {
    const secret = crypto.randomBytes(32).toString("base64url");
    await sql`insert into sessions (id, user_id, expires_at, auth_method) values (${crypto.createHash("sha256").update(secret).digest("hex")}, ${userId}, now() + interval '1 day', 'password')`;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "UTC" });
    await ctx.addCookies([{ name: "calbuz_session", value: secret, url: BASE, httpOnly: true, sameSite: "Lax" }]);
    return watch(await ctx.newPage(), "owner");
  }
  /** Books a time as a client, and returns the page with their booking. */
  async function book(biz, path, start, who, more = "") {
    const page = await visitor(who);
    await page.goto(`${BASE}/${biz.slug}/${path}?start=${start.toISOString()}${more}`);
    await page.locator("#name").fill(who);
    await page.locator("#email").fill(mail(who));
    await page.getByRole("button", { name: /Confirm booking|Send request|Request/ }).click();
    await page.waitForURL("**/b/**", { timeout: 20000 });
    return page;
  }
  const got = (to, subject, n = 1) => until(() => mails(to).filter((m) => m.subject.startsWith(subject)).length >= n);
  const subjects = (who) => mails(mail(who)).map((m) => m.subject);
  const copiesTo = (who) => subjects(who).filter((s) => !s.startsWith("Would you like"));

  /* ---------- Asking, on Pro ---------- */
  const pro = await business("pro", "starter");
  await pro.service("colour", "Colour", { questions: sql.json([{ id: "hair", label: "Hair length", type: "text", required: false }]) });
  await pro.service("cut", "Cut", { requires_approval: true });
  const o = await signedIn(pro.owner);
  await o.goto(`${BASE}/app/settings/copies`);
  const form = o.getByTestId("add-copy");
  const row = (who) => o.getByTestId("copy-row").filter({ hasText: mail(who) });
  async function add(who, pick) {
    await form.getByLabel("Email address").fill(who.includes("@") ? who : mail(who));
    if (pick) {
      await form.getByLabel("Only some").check();
      await form.getByText(pick, { exact: true }).click();
    }
    await form.getByRole("button", { name: "Ask them by email" }).click();
  }
  check(await seen(form), "the settings page has a form for colleagues");
  check(!(await form.getByText("With these people").count()), "no people to choose from on Pro");
  await add(pro.ownerMail);
  check(await seen(form.getByRole("alert").filter({ hasText: "You get these emails already" })), "the owner's own address is refused");
  check((await form.getByLabel("Email address").inputValue()) === pro.ownerMail, "and stays in the form to correct");
  await form.getByLabel("Email address").fill(mail("Cora").toUpperCase());
  await form.getByLabel("Only some").check();
  await form.getByRole("button", { name: "Ask them by email" }).click();
  check(await seen(form.getByRole("alert").filter({ hasText: "Choose at least one service, or all bookings." })), "\"Only some\" needs a choice");
  await form.getByLabel("All of them").check();
  await form.getByRole("button", { name: "Ask them by email" }).click();
  check(await seen(form.getByRole("status").filter({ hasText: `We’ve emailed ${mail("Cora")}` })), "a colleague is asked by email");
  check((await form.getByLabel("Email address").inputValue()) === "", "the form is empty for the next one");
  check(await seen(row("Cora").getByText("Waiting for their yes")), "the list says they haven't answered yet");
  const cora = await pro.copy("Cora");
  check(cora?.status === "asked" && cora.service_ids === null && cora.staff_ids === null, "saved, for all bookings");
  check(!(await o.content()).includes(cora.token), "the owner's page doesn't hold the colleague's private link");
  const [question] = mails(mail("Cora"));
  check(question?.subject === "Would you like copies of Corner Studio’s booking emails?" && /Nothing is sent to you until you say yes/.test(question.text), "the email asks first");
  check(!/calbuz/i.test(question.text.split("\n").slice(1).join("\n")), "and is the business's own on Pro");
  await add("Cora");
  check(await seen(form.getByRole("alert").filter({ hasText: "on your list already" })), "nobody is added twice");

  /* ---------- Yes or no ---------- */
  await book(pro, "colour", at(3, 10), "Ada");
  await got(pro.ownerMail, "Booked: Colour");
  const page = await visitor("Cora");
  await page.goto(link(question, "/c/"));
  check(await seen(page.getByRole("heading", { name: "Would you like copies of booking emails?" })), "the link asks for a yes or a no");
  check(await seen(page.getByTestId("copy-details").getByText("All bookings")), "and says which bookings");
  check((await pro.copy("Cora")).status === "asked", "opening it is not an answer");
  await page.screenshot({ path: `${SHOTS}/asked-phone.png`, fullPage: true });
  check(copiesTo("Cora").length === 0, "no copy before the yes");
  await page.getByRole("button", { name: "Yes, send me copies" }).click();
  check(await seen(page.getByRole("heading", { name: "You get copies of booking emails" })), "they say yes");
  await page.screenshot({ path: `${SHOTS}/on-phone.png`, fullPage: true });

  await o.reload();
  check(await seen(row("Cora").getByText("Getting copies")), "the owner sees that");
  await add("Dan", "Cut");
  check(await seen(row("Dan").getByText(/^Cut/)), "a colleague for one service");
  const dan = await visitor("Dan");
  await dan.goto(link(mails(mail("Dan"))[0], "/c/"));
  await dan.getByRole("button", { name: "Yes, send me copies" }).click();
  await until(async () => (await pro.copy("Dan")).status === "on");

  /* ---------- New bookings ---------- */
  const beaPage = await visitor("Bea");
  await beaPage.goto(`${BASE}/${pro.slug}/colour?start=${at(3, 11).toISOString()}`);
  await beaPage.locator("#name").fill("Bea");
  await beaPage.locator("#email").fill(mail("Bea"));
  await beaPage.getByLabel(/Hair length/).fill("Shoulders");
  await beaPage.getByRole("button", { name: "Confirm booking" }).click();
  await beaPage.waitForURL("**/b/**");
  check(await got(mail("Cora"), "Booked: Colour"), "a new booking is copied");
  const copy = mails(mail("Cora")).at(-1);
  check(copy.text.includes(mail("Bea")) && /Hair length: Shoulders/.test(copy.text), "with the client's details and answers");
  check(copy.subject === mails(pro.ownerMail).at(-1).subject, "under the same subject as the owner's");
  check(!/calbuz/i.test(copy.text.split("\n").slice(1).join("\n")) && !copy.text.includes("/b/"), "without CalBuz or the client's private link");
  check(link(copy, "/c/") === `${BASE}/c/${cora.token}`, "and with a link to stop");
  check(copiesTo("Dan").length === 0, "not to the colleague for another service");

  /* ---------- A request, a move, the owner's yes, a cancellation ---------- */
  const cy = await book(pro, "cut", at(4, 9), "Cyd");
  check((await got(mail("Cora"), "Request: Cut")) && (await got(mail("Dan"), "Request: Cut")), "a request is copied to both");
  check(/still has to say yes/.test(mails(mail("Dan")).at(-1).text), "and says that it isn't sure yet");
  await cy.getByTestId("reschedule").click();
  await cy.waitForURL("**/reschedule");
  await cy.locator("button:not([disabled])", { hasText: /^\d{1,2}:\d{2}/ }).first().click();
  await cy.getByRole("button", { name: "Continue" }).click();
  await cy.getByRole("button", { name: "Confirm new time" }).click();
  await cy.waitForURL("**/b/*?moved=1");
  check((await got(mail("Cora"), "Rescheduled: Cut")) && (await got(mail("Dan"), "Rescheduled: Cut")), "a change of time is copied");
  check(/Was: /.test(mails(mail("Dan")).at(-1).text), "with the old time");
  const [cyd] = await sql`select b.* from bookings b join clients c on c.id = b.client_id where b.business_id = ${pro.id} and c.email = ${mail("Cyd")}`;
  check(cyd.status === "pending_approval" && cyd.reschedule_count === 1, "the request moved and still waits");
  await o.goto(`${BASE}/app?date=${cyd.start_at.toISOString().slice(0, 10)}`);
  await o.getByRole("button", { name: "Approve" }).first().click();
  check((await got(mail("Cora"), "Booked: Cut")) && (await got(mail("Dan"), "Booked: Cut")), "the owner's yes is copied as a booking");
  check(/You're booked with Corner Studio/.test((await until(() => mails(mail("Cyd")).find((m) => m.subject.startsWith("Confirmed: Cut"))))?.text ?? ""), "and the client is told that they're booked, not that they moved again");
  await cy.reload();
  await cy.getByRole("button", { name: "Cancel booking" }).click();
  await cy.getByRole("button", { name: "Yes, cancel" }).click();
  check((await got(mail("Cora"), "Cancelled: Cut")) && (await got(mail("Dan"), "Cancelled: Cut")), "a client's cancellation is copied");
  check(JSON.stringify(copiesTo("Dan").map((s) => s.split(":")[0])) === '["Request","Rescheduled","Booked","Cancelled"]', `each once: ${copiesTo("Dan").map((s) => s.split(":")[0])}`);

  await o.goto(`${BASE}/app?date=${at(3, 11).toISOString().slice(0, 10)}`);
  const beaCard = o.locator("li, article, div").filter({ hasText: "Bea" }).filter({ has: o.getByRole("button", { name: /^Cancel/ }) }).last();
  await beaCard.getByRole("button", { name: /^Cancel/ }).first().click();
  check(await got(mail("Cora"), "Cancelled: Colour"), "a cancellation by the owner is copied too");

  /* ---------- Payments to check ---------- */
  await pro.service("gloss", "Gloss", { price_minor: 5000, deposit_minor: 1000 });
  await sql`insert into payment_methods (business_id, kind, label, value) values (${pro.id}, 'link', 'Bank app', 'https://bank.example/pay')`;
  const eve = await book(pro, "gloss", at(5, 9), "Eve");
  await eve.locator("#claim-ref").fill("TX42");
  await eve.getByTestId("claim-submit").click();
  check(await got(mail("Cora"), "Payment to check: Eve, £10"), "a payment to check is copied");
  check(/Paid: £10(\.00)? by Bank app/.test(mails(mail("Cora")).at(-1).text) && /TX42/.test(mails(mail("Cora")).at(-1).text), "with how much, how and the reference");

  /* ---------- Limits for a new page, asking again ---------- */
  await o.goto(`${BASE}/app/settings/copies`);
  await add("Fay");
  await seen(row("Fay"));
  await add("Gus");
  check(await seen(form.getByRole("alert").filter({ hasText: "A new page can ask 3 people" })), "a new page can ask three people");
  check(!(await row("Fay").getByRole("button", { name: "Ask again" }).count()), "nobody is asked twice in a day");
  await sql`update booking_copies set asked_at = now() - interval '25 hours' where business_id = ${pro.id} and email = ${mail("Fay")}`;
  await sql`update businesses set created_at = now() - interval '3 days' where id = ${pro.id}`;
  await sql`update bookings set start_at = now() - interval '3 hours', end_at = now() - interval '2 hours' where business_id = ${pro.id} and client_id = (select id from clients where business_id = ${pro.id} and email = ${mail("Ada")})`;
  await o.reload();
  await row("Fay").getByRole("button", { name: "Ask again" }).click();
  check(await until(async () => (await pro.copy("Fay")).asks === 2 && mails(mail("Fay")).length === 2), "a day later they can be asked again");
  await o.reload();
  await seen(row("Fay"));
  check(!(await row("Fay").getByRole("button", { name: "Ask again" }).count()), "and then not until the next day");
  await add("Gus");
  check(await seen(row("Gus")), "a page with a history can ask more people");

  /* ---------- Another choice of bookings ---------- */
  await row("Dan").getByText("Change which bookings").click();
  await o.screenshot({ path: `${SHOTS}/owner-desktop.png`, fullPage: true });
  await row("Dan").getByLabel("All of them").check();
  await row("Dan").getByRole("button", { name: "Save" }).click();
  check(await until(async () => (await pro.copy("Dan")).service_ids === null) && await seen(row("Dan").getByText(/^All bookings/)), "the owner can change which bookings");
  await o.setViewportSize({ width: 390, height: 844 });
  await o.screenshot({ path: `${SHOTS}/owner-phone.png`, fullPage: true });
  await o.setViewportSize({ width: 1280, height: 900 });

  /* ---------- Stopping ---------- */
  await dan.goto(link(mails(mail("Dan")).at(-1), "/c/"));
  await dan.getByRole("button", { name: "Stop these emails" }).click();
  check(await seen(dan.getByRole("heading", { name: "You don’t get these emails" })), "a colleague stops from any copy");
  await dan.screenshot({ path: `${SHOTS}/stopped-phone.png`, fullPage: true });
  const one = await fetch(`${BASE}/api/copies/stop?t=${cora.token}`, { method: "POST", body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } });
  check(one.status === 204 && (await pro.copy("Cora")).status === "stopped", "or with their mail app's own button");
  const older = await fetch(`${BASE}/api/copies/stop?t=${cora.token}`, { redirect: "manual" });
  check(older.status === 303 && older.headers.get("location") === `/c/${cora.token}`, "which older mail apps open as a page");
  check((await fetch(`${BASE}/api/copies/stop?t=none`, { method: "POST" })).status === 204, "a wrong link is answered the same way");
  const [coras, dans] = [copiesTo("Cora").length, copiesTo("Dan").length];
  const owners = mails(pro.ownerMail).length;
  await book(pro, "colour", at(6, 9), "Hal");
  await until(() => mails(pro.ownerMail).length > owners);
  await until(async () => (await sql`select 1 from bookings where business_id = ${pro.id} and owner_notified_at is not null and start_at = ${at(6, 9)}`).length);
  await new Promise((r) => setTimeout(r, 1500));
  check(copiesTo("Cora").length === coras && copiesTo("Dan").length === dans, "and then nothing more comes");
  await o.reload();
  check(await seen(row("Dan").getByText("Said no")) && await seen(row("Dan").getByText(/only they can start/)), "the owner sees who stopped");
  await row("Dan").getByRole("button", { name: "Remove" }).click();
  check(await until(async () => !(await row("Dan").count()) && (await pro.copy("Dan"))?.hidden), "and can take them off the list");
  await dan.reload();
  check(!(await seen(dan.getByRole("button", { name: "Yes, send me copies" }), 1500)), "whose link then no longer works");
  const asked = mails(mail("Dan")).length;
  await add("Dan");
  check(await seen(form.getByRole("alert").filter({ hasText: "said no to these emails" })) && mails(mail("Dan")).length === asked, "someone who said no isn't asked again");
  await dan.reload();
  await dan.getByRole("button", { name: "Yes, send me copies" }).click();
  check(!!(await until(async () => (await pro.copy("Dan")).status === "on")), "but can start again themselves");
  await row("Fay").getByRole("button", { name: "Remove" }).click();
  check(!!(await until(async () => !(await pro.copy("Fay")))), "someone who never answered is forgotten when removed");

  /* ---------- Team: by person, and the front desk ---------- */
  const team = await business("team", "business");
  const wash = await team.service("wash", "Wash");
  const [ana] = await sql`insert into staff (business_id, name) values (${team.id}, 'Ana') returning id`;
  const [ben] = await sql`insert into staff (business_id, name) values (${team.id}, 'Ben') returning id`;
  await sql`insert into service_staff (service_id, staff_id) values (${wash}, ${ana.id}), (${wash}, ${ben.id})`;
  const t = await signedIn(team.owner);
  await t.goto(`${BASE}/app/settings/copies`);
  const teamForm = t.getByTestId("add-copy");
  await teamForm.getByLabel("Email address").fill(mail("Gia"));
  await teamForm.getByLabel("Only some").check();
  await teamForm.getByText("Ana", { exact: true }).click();
  await t.screenshot({ path: `${SHOTS}/team-desktop.png`, fullPage: true });
  await teamForm.getByRole("button", { name: "Ask them by email" }).click();
  check(await seen(t.getByTestId("copy-row").getByText(/^All bookings with Ana/)), "Team can choose people");
  const gia = await visitor("Gia");
  await gia.goto(link(mails(mail("Gia"))[0], "/c/"));
  await gia.getByRole("button", { name: "Yes, send me copies" }).click();
  await until(async () => (await team.copy("Gia")).status === "on");
  await book(team, "wash", at(3, 9), "Ida", `&staff=${ben.id}`);
  await got(team.ownerMail, "Booked: Wash");
  await book(team, "wash", at(3, 12), "Jan", `&staff=${ana.id}`);
  check(await got(mail("Gia"), "Booked: Wash"), "a booking with that person is copied");
  check(copiesTo("Gia").length === 1 && /With: Ana/.test(mails(mail("Gia")).at(-1).text), "one with somebody else isn't");
  const desk = async (who, source, hour) => {
    await t.goto(`${BASE}/app/bookings/new`);
    await t.getByText(source, { exact: true }).click();
    await t.getByLabel("Client name").fill(who);
    await t.locator("#email").fill(mail(who));
    await t.locator("#staffId").selectOption({ label: "Ana" });
    await t.getByLabel("Date").fill(at(4, hour).toISOString().slice(0, 10));
    await t.getByLabel("Time").fill(`${String(hour).padStart(2, "0")}:00`);
    await t.getByRole("main").getByRole("button", { name: /Add booking|Save|Book/ }).first().click();
    return until(async () => (await sql`select b.id from bookings b join clients c on c.id = b.client_id where b.business_id = ${team.id} and c.name = ${who}`).length);
  };
  await desk("Kay", "Walk-in", 9);
  await desk("Lou", "Phone call", 11);
  check(await until(() => mails(mail("Gia")).some((m) => /Lou/.test(m.text))), "a booking taken by phone is copied");
  check(!mails(mail("Gia")).some((m) => /Kay/.test(m.text)), "a walk-in isn't");

  /* ---------- Back to Free, suspended ---------- */
  await sql`update businesses set plan = 'free' where id = ${team.id}`;
  const before = mails(team.ownerMail).length;
  await book(team, "wash", at(7, 9), "Max", `&staff=${ana.id}`);
  await until(() => mails(team.ownerMail).length > before);
  await new Promise((r) => setTimeout(r, 1500));
  check(!mails(mail("Gia")).some((m) => /Max/.test(m.text)), "no copies on Free");
  await t.goto(`${BASE}/app/settings/copies`);
  check(await seen(t.getByText("Available on Pro and Team.")), "whose owner is told which plans have them");
  await sql`update businesses set suspended_at = now() where id = ${team.id}`;
  await gia.reload();
  check(!(await seen(gia.getByRole("button", { name: "Stop these emails" }), 1500)), "a closed business's link shows nothing");

  await browser.close();
  await sql.end();
  if (errors.length) {
    console.error(`\n${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nCopies E2E passed");
})().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
