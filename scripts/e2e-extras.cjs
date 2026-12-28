/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for service extras, against a running server on a LOCAL database. Emails are read from its log.
 *
 *   npm run build
 *   CRON_SECRET=e2e-cron npm start > /tmp/server.log 2>&1
 *   SERVER_LOG=/tmp/server.log CRON_SECRET=e2e-cron BASE_URL=http://localhost:3000 npm run test:e2e:extras
 *
 * Screenshots go to ./e2e-shots/extras (or $SHOTS_DIR/extras).
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SERVER_LOG = process.env.SERVER_LOG;
const CRON = process.env.CRON_SECRET;
const SHOTS = `${process.env.SHOTS_DIR || "e2e-shots"}/extras`;
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!CRON || !SERVER_LOG) {
  console.error("Set CRON_SECRET and SERVER_LOG.");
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
const mails = (to) =>
  fs
    .readFileSync(SERVER_LOG, "utf8")
    .split("[email] to=")
    .slice(1)
    .filter((m) => m.startsWith(`${to} `))
    .map((m) => ({ subject: (m.match(/subject="([^"]*)"/) || [])[1], text: m.slice(0, 2500) }));
const got = (to, subject) => until(() => mails(to).filter((m) => m.subject?.startsWith(subject)).at(-1));

(async () => {
  const stamp = Date.now().toString(36);
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const at = (n, hour) => `${day(n)}T${String(hour).padStart(2, "0")}:00:00.000Z`;
  const mail = (name) => `${name.toLowerCase()}.${stamp}@example.com`;
  const TREATMENT = { id: "treat001", name: "Treatment", note: "With argan oil", priceMinor: 1000, minutes: 15, max: 3 };
  const BLOWDRY = { id: "blowdry1", name: "Blow-dry", note: "", priceMinor: 1500, minutes: 30, max: 1 };
  const TEA = { id: "teacups1", name: "Tea", note: "", priceMinor: 0, minutes: 0, max: 1 };

  /** Open 9 to 12 every day, a time every hour: a visit of an hour can start at 9, 10 or 11, one of 90 minutes at 9 or 10. */
  async function business(name, plan, more = {}) {
    const [user] = await sql`insert into users (email, name) values (${mail(`owner-${name}`)}, 'Owner Extra') returning id`;
    const row = {
      plan, owner_id: user.id, slug: `e2e-extra-${name}-${stamp}`, name: "Corner Studio", timezone: "UTC", country: "GB", currency: "GBP", contact_mode: "email",
      min_notice_minutes: 0, slot_increment_minutes: 60, friday_break_enabled: false, booking_window_days: 30, allow_pay_at_visit: true, ...more,
    };
    const [b] = await sql`insert into businesses ${sql(row)} returning id`;
    for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${b.id}, ${d}, 540, 720)`;
    const service = async (path, title, over = {}) => {
      const { extras = [], ...rest } = over;
      const s = { business_id: b.id, slug: path, name: title, kind: "one_on_one", capacity: 1, duration_minutes: 60, price_minor: 5000, deposit_minor: 0, extras: sql.json(extras), ...rest };
      return (await sql`insert into services ${sql(s)} returning id`)[0].id;
    };
    const last = async () => (await sql`select b.*, c.email from bookings b join clients c on c.id = b.client_id where b.business_id = ${b.id} order by b.code desc limit 1`)[0];
    return { id: b.id, slug: row.slug, owner: user.id, ownerMail: mail(`owner-${name}`), service, last };
  }

  const browser = await chromium.launch();
  const watch = (page, who) => {
    page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => errors.push(`${who} pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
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
  const extra = (page, name) => page.getByTestId("extra").filter({ hasText: name });
  const add = (page, name) => extra(page, name).getByRole("button", { name: /^Add/ }).click();
  const times = (page) => page.getByTestId("times").getByRole("button", { name: /^\d{1,2}:\d{2}/ });
  /** Fills in who they are and books. */
  async function confirm(page, who) {
    await page.locator("#name").fill(who);
    await page.locator("#email").fill(mail(who));
    await page.getByRole("button", { name: "Confirm booking" }).click();
    await page.waitForURL("**/b/**");
  }

  try {
    /* ---------- The owner sets extras up ---------- */
    const pro = await business("pro", "starter");
    const cutId = await pro.service("cut", "Cut", { max_per_day: null });
    const owner = await signedIn(pro.owner);
    await owner.goto(`${BASE}/app/services/${cutId}`);
    const editor = owner.getByTestId("extras-editor");
    await editor.getByRole("button", { name: "Add an extra" }).click();
    await editor.getByLabel("Price").fill("10");
    await owner.getByRole("button", { name: "Save changes" }).click();
    check(await seen(owner.getByText("Give each extra a name.")), "an extra without a name isn't saved");
    check((await editor.getByLabel("Price").inputValue()) === "10", "and what was typed stays");
    await editor.getByLabel("Extra 1", { exact: true }).fill("Treatment");
    await editor.getByLabel("Adds (min)").fill("15");
    await editor.getByLabel("Up to").fill("3");
    await editor.getByLabel("About extra 1").fill("With argan oil");
    await editor.getByRole("button", { name: "Add an extra" }).click();
    const second = editor.getByTestId("extra-row").nth(1);
    await second.getByLabel("Extra 2", { exact: true }).fill("Blow-dry");
    await second.getByLabel("Price").fill("15");
    await second.getByLabel("Adds (min)").fill("30");
    await second.scrollIntoViewIfNeeded();
    await owner.screenshot({ path: `${SHOTS}/editor-desktop.png` });
    await owner.getByRole("button", { name: "Save changes" }).click();
    await owner.waitForURL("**/app/services");
    const [{ extras }] = await sql`select extras from services where id = ${cutId}`;
    check(extras.length === 2 && extras[0].priceMinor === 1000 && extras[0].minutes === 15 && extras[0].max === 3 && extras[0].note === "With argan oil" && extras[1].max === 1, "extras are saved with price, time and limit");
    check(await seen(owner.getByText("2 extras")), "the list of services says how many there are");

    /* ---------- A client adds them ---------- */
    const p = await visitor("client");
    await p.goto(`${BASE}/${pro.slug}/cut?start=${at(3, 10)}`);
    check(await seen(p.getByRole("button", { name: "Add extras" })), "a link with a time offers extras next to the details");
    await p.getByRole("button", { name: "Add extras" }).click();
    check((await until(async () => (await times(p).count()) === 3)) && (await times(p).allInnerTexts()).join() !== "", "an hour's visit can start at three times");
    check((await extra(p, "Treatment").innerText()).includes("+£10 · 15 min") && (await extra(p, "Treatment").innerText()).includes("With argan oil"), "each extra shows its price, time and note");
    await add(p, "Treatment");
    await p.getByRole("button", { name: "One more Treatment" }).click();
    check((await p.getByTestId("extras-total").innerText()) === "Total £70 · 1 h 30 min", "the total follows, in money and time");
    check(await until(async () => (await times(p).count()) === 2), "a longer visit has fewer times");
    check(await seen(p.getByRole("button", { name: "Continue" })), "the time they had is kept while it fits");
    await p.screenshot({ path: `${SHOTS}/picker-phone.png`, fullPage: true });
    await p.getByRole("button", { name: "One more Treatment" }).click();
    check(await p.getByRole("button", { name: "One more Treatment" }).isDisabled(), "no more than the owner allows");
    await p.getByRole("button", { name: "One less Treatment" }).click();
    await add(p, "Blow-dry");
    check(await until(async () => (await p.getByTestId("extras-total").innerText()) === "Total £85 · 2 hours"), "several extras add up");
    await until(async () => (await times(p).count()) === 2);
    await p.getByRole("button", { name: "Continue" }).click();
    await p.getByTestId("booking-summary").waitFor();
    const summary = await p.getByTestId("booking-summary").innerText();
    check(summary.includes("+ Treatment × 2, Blow-dry") && /10:00.*–.*12:00/s.test(summary), "the summary names them and when the visit ends");
    const lines = await p.getByTestId("price-lines").innerText();
    check(/Cut\s+£50/.test(lines) && /Treatment × 2\s+£20/.test(lines) && /Blow-dry\s+£15/.test(lines) && (await p.getByTestId("price-total").innerText()) === "£85", "the price is broken down");
    await p.screenshot({ path: `${SHOTS}/details-phone.png`, fullPage: true });
    await confirm(p, "Ann");
    const ann = await pro.last();
    check(ann.total_minor === 8500 && ann.amount_due_minor === 8500 && ann.payment_status === "pay_at_visit" && ann.end_at - ann.start_at === 2 * 3600_000, "the booking holds the full price and length");
    check(ann.extras.length === 2 && ann.extras[0].quantity === 2 && ann.extras[0].priceMinor === 1000, "and what was added");
    check((await p.getByTestId("booked-extra").allInnerTexts()).join() === "+ Treatment × 2,+ Blow-dry" && (await p.getByTestId("booking-total").innerText()) === "£85" && (await seen(p.getByText("2 hours"))), "their page shows the extras, the length and the total");
    await p.screenshot({ path: `${SHOTS}/booked-phone.png`, fullPage: true });
    const [toClient, toOwner] = [await got(mail("ann"), "Confirmed: Cut"), await got(pro.ownerMail, "Booked: Cut")];
    check(toClient?.text.includes("Extras: Treatment × 2, Blow-dry") && toClient.text.includes("Pay at visit: £85"), "the client's email has them");
    check(toOwner?.text.includes("Extras: Treatment × 2, Blow-dry"), "and so does the owner's");

    // Nobody else can start while the longer visit runs.
    const open = async (n, q = "") => (await (await p.request.get(`${BASE}/api/availability?b=${pro.slug}&s=cut&from=${day(n)}&days=1${q}`)).json()).days[0].slots.map((s) => s.start.slice(11, 16)).join();
    check((await open(3)) === "09:00", "the time is taken for as long as the visit lasts");

    /* ---------- The owner's side ---------- */
    await owner.goto(`${BASE}/app?date=${day(3)}`);
    await owner.getByTestId("booking-extras").waitFor();
    check((await owner.getByTestId("booking-extras").innerText()) === "+ Treatment × 2, Blow-dry", "the owner's card lists them");
    await owner.screenshot({ path: `${SHOTS}/card-desktop.png` });
    await owner.getByRole("button", { name: /Mark (as )?paid|Paid in full|Payment received|Record payment/i }).first().click();
    check(await until(async () => (await pro.last()).amount_paid_minor === 8500), "a payment counts the extras");
    const csv = await (await owner.request.get(`${BASE}/app/bookings/export?view=upcoming`)).text();
    check(/Answers,Extras,Total/.test(csv.split("\r\n")[0]) && csv.includes('"Treatment × 2, Blow-dry",£85'), "the download has them too");

    /* ---------- Moving keeps them ---------- */
    await p.getByTestId("reschedule").click();
    await p.waitForURL("**/reschedule");
    check((await p.getByTestId("extras-picker").count()) === 0, "extras can't change while moving");
    await times(p).filter({ hasNotText: "Your time" }).first().click();
    await p.getByRole("button", { name: "Continue" }).click();
    await p.getByRole("button", { name: "Confirm new time" }).click();
    await p.waitForURL("**moved=1");
    const moved = await pro.last();
    check(moved.end_at - moved.start_at === 2 * 3600_000 && moved.extras.length === 2 && moved.total_minor === 8500, "a moved visit keeps its extras, length and price");

    /* ---------- An extra that's gone ---------- */
    const late = await visitor("late");
    await late.goto(`${BASE}/${pro.slug}/cut?start=${at(5, 9)}&x=${extras[0].id}:1`);
    check((await late.getByTestId("summary-extras").innerText()) === "+ Treatment", "a link can choose extras");
    await sql`update services set extras = ${sql.json([BLOWDRY])} where id = ${cutId}`;
    await late.locator("#name").fill("Lou");
    await late.locator("#email").fill(mail("lou"));
    await late.getByRole("button", { name: "Confirm booking" }).click();
    check(await seen(late.getByText("One of the extras isn’t offered any more")), "an extra taken off meanwhile isn't sold");
    await late.goto(`${BASE}/${pro.slug}/cut?start=${at(5, 9)}&x=${extras[0].id}:1`);
    check((await seen(late.getByTestId("booking-summary"))) && (await late.getByTestId("summary-extras").count()) === 0, "and an old link just leaves it out");

    /* ---------- Deposits, codes, members, weekly visits, classes ---------- */
    const [dep, code, classId] = [
      await pro.service("colour", "Colour", { deposit_minor: 2000, extras: [TREATMENT] }),
      await pro.service("coded", "Coded", { coupon_code: "WELCOME", coupon_percent: 10, allow_recurring: true, extras: [TREATMENT] }),
      await pro.service("yoga", "Yoga", { kind: "group", capacity: 5, price_minor: 0, extras: [{ ...TREATMENT, name: "Mat hire", id: "mathire1", note: "" }, TEA] }),
    ];
    const q = await visitor("various");
    await q.goto(`${BASE}/${pro.slug}/colour?start=${at(6, 9)}&x=treat001:1`);
    check(/£20 deposit is due/.test(await q.locator("form").innerText()) && (await q.getByTestId("price-total").innerText()) === "£60", "the deposit stays the same");
    await confirm(q, "Dee");
    const dee = await pro.last();
    check(dee.service_id === dep && dee.payment_status === "due" && dee.amount_due_minor === 2000 && dee.total_minor === 6000, "only the deposit is asked for");
    check((await q.getByTestId("booking-total").innerText()) === "£60" && (await seen(q.getByText("£20 deposit due"))), "their page shows both");
    check((await got(mail("dee"), "Confirmed: Colour"))?.text.match(/Total: £60\s+Deposit due: £20/), "and their email");
    await owner.goto(`${BASE}/app?date=${day(6)}`);
    await owner.getByRole("button", { name: "Deposit received" }).click();
    check(await until(async () => (await pro.last()).payment_status === "deposit_paid"), "a paid deposit isn't the whole price");

    await q.goto(`${BASE}/${pro.slug}/coded?start=${at(7, 9)}&x=treat001:2`);
    await q.locator("#coupon").fill("WELCOME");
    await q.getByRole("button", { name: "Apply" }).click();
    await q.getByText("Discount applied").waitFor();
    check((await q.getByTestId("price-total").innerText()) === "£65", "a discount code is for the service, not the extras");
    await q.locator('select[name="count"]').selectOption("2");
    check((await q.getByTestId("price-total").innerText()) === "£130", "weekly visits each have them");
    await confirm(q, "Cody");
    const weekly = await sql`select extras, total_minor, end_at - start_at as length from bookings where service_id = ${code} order by start_at`;
    check(weekly.length === 2 && weekly.every((w) => w.total_minor === 6500 && w.extras[0].quantity === 2 && w.length === "01:30:00"), "both visits are booked with them");

    const memberToken = crypto.randomBytes(18).toString("base64url");
    await sql`insert into members (business_id, email, name, link_token) values (${pro.id}, ${mail("mem")}, 'Mem Berry', ${memberToken})`;
    await sql`update services set member_free_per_quarter = 5 where id = ${dep}`;
    await q.goto(`${BASE}/${pro.slug}/colour?m=${memberToken}&start=${at(8, 9)}&x=treat001:1`);
    await q.getByTestId("price-lines").waitFor();
    const theirs = `${await q.getByTestId("price-lines").innerText()} = ${await q.getByTestId("price-total").innerText()}`;
    check(/Colour\s+Free\s+Treatment\s+£10 = £10/.test(theirs), `a member's free visit doesn't cover extras (${theirs.replace(/\s+/g, " ")})`);
    await q.getByRole("button", { name: "Confirm booking" }).click();
    await q.waitForURL("**/b/**");
    const mem = await pro.last();
    check(mem.member_perk === "free" && mem.amount_due_minor === 1000 && mem.total_minor === 1000 && mem.payment_status === "pay_at_visit", "they pay for the extra alone");

    await q.goto(`${BASE}/${pro.slug}/yoga`);
    await extra(q, "Mat hire").waitFor();
    check((await extra(q, "Mat hire").innerText()).includes("+£10") && !(await extra(q, "Mat hire").innerText()).includes("min"), "a class's extras add no time");
    await add(q, "Mat hire");
    await add(q, "Tea");
    check((await q.getByTestId("extras-total").innerText()) === "Total £10 · 1 hour", "a free class with a paid extra costs the extra");
    await times(q).first().click();
    await q.getByRole("button", { name: "Continue" }).click();
    await confirm(q, "Yoko");
    const yoko = await pro.last();
    check(yoko.service_id === classId && yoko.amount_due_minor === 1000 && yoko.end_at - yoko.start_at === 3600_000, "and is booked like that");

    /* ---------- The waiting list remembers them ---------- */
    const wait = await pro.service("facial", "Facial", { waitlist: true, extras: [BLOWDRY] });
    const [filler] = await sql`insert into clients (business_id, name, email) values (${pro.id}, 'Filler', ${mail("filler")}) returning id`;
    // 11:00 is left on day 12: enough for the hour, too little for 90 minutes.
    const block = async (hours, from) => (await sql`insert into bookings (business_id, service_id, client_id, code, manage_token, start_at, end_at, status, source, confirmation_email_at, owner_notified_at)
      values (${pro.id}, ${wait}, ${filler.id}, (select max(code) + 1 from bookings where business_id = ${pro.id}), ${crypto.randomBytes(18).toString("base64url")}, ${at(12, from)}, ${at(12, from + hours)}, 'confirmed', 'phone', now(), now()) returning id`)[0].id;
    const blocked = await block(2, 9);
    const w = await visitor("waiting");
    await w.goto(`${BASE}/${pro.slug}/facial`);
    await add(w, "Blow-dry");
    await until(async () => (await times(w).count()) > 0);
    await w.getByRole("button", { name: /Join the waiting list/ }).first().click();
    check((await w.getByTestId("waitlist-what").innerText()).includes("+ Blow-dry"), "the waiting list form names the extras");
    await w.getByLabel("First day").fill(day(12));
    await w.getByLabel("Last day").fill(day(12));
    await w.locator("#wait-name").fill("Wes");
    await w.locator("#wait-email").fill(mail("wes"));
    await w.getByRole("button", { name: "Join the waiting list", exact: true }).click();
    check(await seen(w.getByTestId("waitlist-joined")), "a gap that's too short for the extras isn't offered");
    await sql`delete from bookings where id = ${blocked}`;
    await p.request.get(`${BASE}/api/cron/reminders`, { headers: { authorization: `Bearer ${CRON}` } });
    const opened = await got(mail("wes"), "New times for Facial");
    check(opened?.text.includes("Extras: Blow-dry"), "the email about new times names the extras");
    const page = (opened?.text.match(/https?:\/\/\S+/g) || []).find((u) => u.includes("/w/"));
    await w.goto(page.replace(/^https?:\/\/[^/]+/, BASE));
    await w.getByTestId("waitlist-times").waitFor();
    check((await w.getByTestId("waitlist-request").innerText()).includes("+ Blow-dry"), "and so does their page");
    await w.getByRole("link", { name: /^Book / }).first().click();
    await w.getByTestId("summary-extras").waitFor();
    check((await w.getByTestId("summary-extras").innerText()) === "+ Blow-dry", "a time from the list opens with the extras chosen");

    /* ---------- The front desk ---------- */
    const team = await business("team", "business");
    await team.service("wash", "Wash", { extras: [TREATMENT, BLOWDRY] });
    await team.service("plain", "Plain");
    const desk = await signedIn(team.owner);
    await desk.goto(`${BASE}/app/bookings/new?date=${day(2)}`);
    await desk.locator("#serviceId").selectOption({ label: "Plain (60 min)" });
    check((await desk.getByTestId("desk-extras").count()) === 0, "the desk form has no extras for a service without them");
    await desk.locator("#serviceId").selectOption({ label: "Wash (60 min)" });
    await desk.getByTestId("desk-extras").waitFor();
    await add(desk, "Treatment");
    check(await seen(desk.getByText("Total £60 · 1 h 15 min")), "and adds them up");
    await desk.getByLabel("Client name").fill("Walter");
    await desk.locator("#email").fill(mail("walter"));
    await desk.getByLabel("Time").fill("09:00");
    await desk.screenshot({ path: `${SHOTS}/desk-desktop.png`, fullPage: true });
    await desk.getByRole("button", { name: "Book it" }).click();
    await desk.waitForURL("**booked=**");
    const walter = await team.last();
    check(walter.amount_due_minor === 6000 && walter.total_minor === 6000 && walter.extras[0].id === "treat001" && walter.end_at - walter.start_at === 75 * 60_000, "a desk booking holds them");

    /* ---------- Free ---------- */
    const free = await business("free", "free");
    const freeId = await free.service("cut", "Cut", { extras: [TREATMENT] });
    const f = await visitor("free");
    await f.goto(`${BASE}/${free.slug}/cut?start=${at(3, 9)}&x=treat001:1`);
    await f.getByTestId("booking-summary").waitFor();
    check((await f.getByRole("button", { name: /extras/ }).count()) === 0 && (await f.getByTestId("price-total").innerText()) === "£50", "on Free there are none");
    await confirm(f, "Fay");
    check((await free.last()).extras === null, "and none can be booked");
    const freeOwner = await signedIn(free.owner);
    await freeOwner.goto(`${BASE}/app/services/${freeId}`);
    check(await seen(freeOwner.getByRole("link", { name: "Offer extras with Pro →" })), "the owner sees that they come with Pro");
    await freeOwner.getByRole("button", { name: "Save changes" }).click();
    await freeOwner.waitForURL("**/app/services");
    check((await sql`select extras from services where id = ${freeId}`)[0].extras.length === 1, "saving on Free keeps the extras for later");
  } catch (e) {
    errors.push(`stopped: ${e.stack}`);
    console.error(e);
    for (const ctx of browser.contexts()) for (const [i, page] of ctx.pages().entries()) await page.screenshot({ path: `${SHOTS}/stopped-${browser.contexts().indexOf(ctx)}-${i}.png` }).catch(() => {});
  } finally {
    await browser.close();
    await sql.end();
  }
  console.log(errors.length ? `\n${errors.length} PROBLEM(S):\n- ${errors.join("\n- ")}` : "\nALL GOOD");
  process.exit(errors.length ? 1 : 0);
})();
