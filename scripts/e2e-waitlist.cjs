/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for the waiting list, against a running server on a LOCAL database. Emails are read from its log.
 *
 *   npm run build
 *   CRON_SECRET=e2e-cron npm start > /tmp/server.log 2>&1
 *   SERVER_LOG=/tmp/server.log CRON_SECRET=e2e-cron BASE_URL=http://localhost:3000 npm run test:e2e:waitlist
 *
 * Screenshots go to ./e2e-shots/waitlist (or $SHOTS_DIR/waitlist).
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
const SHOTS = `${process.env.SHOTS_DIR || "e2e-shots"}/waitlist`;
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
    await new Promise((r) => setTimeout(r, 200));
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
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const at = (d, hour) => new Date(`${d}T${String(hour).padStart(2, "0")}:00:00.000Z`);
  const mail = (name) => `${name.toLowerCase()}.${stamp}@example.com`;
  const token = () => crypto.randomBytes(18).toString("base64url");

  /** A business open 9 to 12 every day, so a service of an hour has three times a day. */
  async function business(name, plan) {
    const [user] = await sql`insert into users (email, name) values (${mail(`owner-${name}`)}, 'Owner Waiting') returning id`;
    const slug = `e2e-wait-${name}-${stamp}`;
    const [b] = await sql`
      insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days)
      values (${plan}, ${user.id}, ${slug}, 'Corner Studio', 'UTC', 'GB', 'GBP', 'email', 0, 60, false, 45) returning id`;
    for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${b.id}, ${d}, 540, 720)`;
    const [filler] = await sql`insert into clients (business_id, name, email) values (${b.id}, 'Filler', ${mail("filler")}) returning id`;
    const service = async (path, title, more = {}) => {
      const row = { business_id: b.id, slug: path, name: title, kind: "one_on_one", capacity: 1, duration_minutes: 60, price_minor: 0, deposit_minor: 0, waitlist: true, ...more };
      const [s] = await sql`insert into services ${sql(row)} returning id`;
      return s.id;
    };
    /** Takes a time without the app noticing. */
    const fill = async (serviceId, start, staffId = null) => {
      const [bk] = await sql`
        insert into bookings (business_id, service_id, client_id, staff_id, code, manage_token, start_at, end_at, status, source, confirmation_email_at, owner_notified_at)
        values (${b.id}, ${serviceId}, ${filler.id}, ${staffId}, (select coalesce(max(code), 1000) + 1 from bookings where business_id = ${b.id}), ${token()}, ${start}, ${new Date(start.getTime() + 3600_000)}, 'confirmed', 'phone', now(), now()) returning id`;
      return bk.id;
    };
    const entry = async (who) => (await sql`select * from waitlist_entries where business_id = ${b.id} and email = ${mail(who)} order by created_at desc`)[0];
    return { id: b.id, slug, owner: user.id, service, fill, entry };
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
  const visitor = async (who, options = { ...devices["iPhone 13"] }) => watch(await (await browser.newContext({ timezoneId: "UTC", ...options })).newPage(), who);
  async function signedIn(userId) {
    const secret = crypto.randomBytes(32).toString("base64url");
    await sql`insert into sessions (id, user_id, expires_at, auth_method) values (${crypto.createHash("sha256").update(secret).digest("hex")}, ${userId}, now() + interval '1 day', 'password')`;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "UTC" });
    await ctx.addCookies([{ name: "calbuz_session", value: secret, url: BASE, httpOnly: true, sameSite: "Lax" }]);
    return watch(await ctx.newPage(), "owner");
  }
  async function openForm(page, biz, path) {
    await page.goto(`${BASE}/${biz.slug}/${path}`);
    await page.getByRole("button", { name: /Join the waiting list/ }).first().click();
    await page.getByTestId("waitlist-form").waitFor();
  }
  async function ask(page, who, { from, to, part } = {}) {
    if (from) await page.getByLabel("First day").fill(from);
    if (to) await page.getByLabel("Last day").fill(to);
    if (part) await page.getByRole("button", { name: new RegExp(`^${part}`) }).click();
    await page.locator("#wait-name").fill(who);
    await page.locator("#wait-email").fill(mail(who));
    await page.getByRole("button", { name: "Join the waiting list", exact: true }).click();
  }
  const joined = (page) => seen(page.getByRole("heading", { name: "You’re on the waiting list" }));
  /** Books a time as a client, and returns the page with their booking. */
  async function book(biz, path, start, who) {
    const page = await visitor(who);
    await page.goto(`${BASE}/${biz.slug}/${path}?start=${start.toISOString()}`);
    await page.locator("#name").fill(who);
    await page.locator("#email").fill(mail(who));
    await page.getByRole("button", { name: "Confirm booking" }).click();
    await page.waitForURL("**/b/**", { timeout: 20000 });
    return page;
  }
  async function cancel(page) {
    await page.getByRole("button", { name: "Cancel booking" }).click();
    await page.getByRole("button", { name: "Yes, cancel" }).click();
  }
  const cron = async () => {
    const res = await fetch(`${BASE}/api/cron/reminders`, { headers: { Authorization: `Bearer ${CRON}` } });
    if (!res.ok) throw new Error(`cron answered ${res.status}`);
    return (await res.json()).waitlists;
  };
  const D = day(3);
  const next = day(4);

  /* ---------- A full day: joining, and hearing when it opens ---------- */
  const pro = await business("pro", "starter");
  const cut = await pro.service("cut", "Haircut");
  await pro.fill(cut, at(D, 9));
  const quiet = await pro.fill(cut, at(D, 10));
  const ana = await book(pro, "cut", at(D, 11), "Ana");

  const ben = await visitor("Ben");
  await ben.goto(`${BASE}/${pro.slug}/cut`);
  check(await seen(ben.getByRole("button", { name: "Nothing suits you? Join the waiting list" })), "the booking page offers the waiting list under the times");
  await ben.screenshot({ path: `${SHOTS}/times-phone.png`, fullPage: true });
  await openForm(ben, pro, "cut");
  await ben.screenshot({ path: `${SHOTS}/form-phone.png`, fullPage: true });
  await ask(ben, "Ben", { from: D, to: D, part: "Morning" });
  check(await joined(ben), "a client joins the list for a day that's full");
  await ben.screenshot({ path: `${SHOTS}/joined-phone.png`, fullPage: true });
  const benRow = await pro.entry("Ben");
  check(benRow?.status === "waiting" && benRow.part_of_day === "morning" && benRow.timezone === "UTC", "their days and part of the day are saved");
  const hello = await until(() => mails(mail("Ben"))[0]);
  check(hello?.subject === "You're on the waiting list: Haircut", `they get an email that says so (${hello?.subject})`);
  check(!/CalBuz/.test(hello?.text ?? "CalBuz"), "the email says nothing of CalBuz on Pro");
  const [bell] = await until(async () => { const r = await sql`select title, body, href from notifications where business_id = ${pro.id} and kind = 'waitlist.joined'`; return r.length ? r : null; }) ?? [];
  check(bell?.title === "Ben joined your waiting list" && bell.href === "/app/waitlist", "the owner gets a notice");

  await ben.goto(link(hello, "/w/"));
  check(await seen(ben.getByRole("heading", { name: "You’re on the waiting list" })) && (await seen(ben.getByTestId("waitlist-none"))), "the link in it shows their request, with nothing open yet");
  await ben.screenshot({ path: `${SHOTS}/request-phone.png`, fullPage: true });
  check(/noindex/.test(await ben.locator('meta[name="robots"]').getAttribute("content")), "search engines are asked to skip that page");
  check((await fetch(link(hello, "/w/"))).headers.get("referrer-policy") === "strict-origin", "and it tells the next page only which site it was");

  await openForm(ben, pro, "cut");
  await ask(ben, "Ben", { from: D, to: D, part: "Morning" });
  check(await seen(ben.getByRole("heading", { name: "You’re already on the list" })), "asking twice for the same makes one request");
  check(mails(mail("Ben")).length === 1 && (await sql`select count(*)::int n from waitlist_entries where business_id = ${pro.id}`)[0].n === 1, "and one email");

  // Cara would also take the day after, which has times now.
  const cara = await visitor("Cara", { viewport: { width: 1280, height: 900 } });
  await openForm(cara, pro, "cut");
  await ask(cara, "Cara", { from: D, to: next });
  const open = cara.getByTestId("waitlist-open");
  check(await seen(open) && (await open.getByRole("button").count()) === 3, "times that suit and are open now are shown first");
  await cara.screenshot({ path: `${SHOTS}/open-now-desktop.png`, fullPage: true });
  check(!(await pro.entry("Cara")), "and nobody is put on the list yet");
  await open.getByRole("button", { name: /10:00/ }).click();
  check(await seen(cara.locator("#name")) && (await seen(cara.getByText(/10:00\s?AM/))), "choosing one goes on to book it");
  await openForm(cara, pro, "cut");
  await ask(cara, "Cara", { from: D, to: next });
  const other = cara.getByRole("button", { name: "None of these work, join the list" });
  await other.waitFor();
  await cara.getByLabel("Last day").fill(D);
  check(!(await open.count()) && !(await other.count()), "changing the days asks afresh");
  await cara.getByLabel("Last day").fill(next);
  await other.click();
  check(await joined(cara), "or they join for other times on those days");
  const caraRow = await pro.entry("Cara");
  check(caraRow?.told.length === 3 && caraRow.told_count === 0, "the times they turned down count as known");

  // Dan can only come in the afternoon, when the business is closed.
  const dan = await visitor("Dan");
  await openForm(dan, pro, "cut");
  await ask(dan, "Dan", { from: D, to: D, part: "Afternoon" });
  await joined(dan);
  await until(() => mails(mail("Dan"))[0]);

  await cancel(ana);
  const opened = await until(() => mails(mail("Ben"))[1]);
  check(/^A time opened: Haircut, .*11:00\sAM$/.test(opened?.subject ?? ""), `a cancelled booking opens a time, and Ben hears at once (${opened?.subject})`);
  check(!!(await until(() => mails(mail("Cara"))[1])), "so does Cara");
  check(mails(mail("Dan")).length === 1, "Dan, who asked for afternoons, hears nothing");
  check(!/CalBuz/.test(opened?.text ?? "CalBuz"), "that email says nothing of CalBuz either");
  await cara.goto(link(mails(mail("Cara"))[1], "/w/"));
  check(await seen(cara.getByTestId("waitlist-times")) && (await cara.getByTestId("waitlist-times").getByRole("link").count()) === 4, "Cara's page lists every time that suits her now");
  await cara.screenshot({ path: `${SHOTS}/request-open-desktop.png`, fullPage: true });

  await ben.goto(link(opened, `/${pro.slug}/cut?`));
  check(await seen(ben.locator("#name")) && (await ben.locator("#name").inputValue()) === "Ben" && (await ben.locator("#email").inputValue()) === mail("Ben"), "the email's button opens that time with name and email filled in");
  await ben.getByRole("button", { name: "Confirm booking" }).click();
  await ben.waitForURL("**/b/**", { timeout: 20000 });
  check(!!(await until(async () => (await pro.entry("Ben")).status === "booked")), "booking it takes Ben off the list");
  const benBooking = ben.url();
  await ben.goto(link(hello, "/w/"));
  check(await seen(ben.getByRole("heading", { name: "You have a booking" })), "and his waiting list page says so");
  check((await pro.entry("Cara")).status === "waiting", "Cara keeps waiting");
  check(!!(await until(async () => (await pro.entry("Cara")).told.some((t) => t.start === at(D, 11).toISOString() && t.gone))), "the time she was told about is marked as gone");

  await ben.goto(benBooking);
  await cancel(ben);
  check(!!(await until(() => mails(mail("Cara"))[2])), "when it opens again, she hears again");
  check(mails(mail("Ben")).filter((m) => /opened/.test(m.subject)).length === 1, "Ben, who is off the list, doesn't");

  /* ---------- Two checks at the same moment, and what the daily job tidies up ---------- */
  await sql`update bookings set status = 'cancelled' where id = ${quiet}`;
  const old = (who, to, more = {}) => sql`insert into waitlist_entries ${sql({ business_id: pro.id, service_id: cut, name: who, email: mail(who), from_date: to, to_date: to, part_of_day: "any", timezone: "UTC", token: token(), visitor: "v", ...more })}`;
  await old("Past", day(-3));
  await old("Ancient", day(-70), { status: "expired" });
  await sql`update waitlist_entries set visitor = 'v', created_at = now() - interval '2 days' where id = ${caraRow.id}`;
  await Promise.all([cron(), cron(), cron()]);
  await until(() => mails(mail("Cara"))[3], 5000);
  await new Promise((r) => setTimeout(r, 1000));
  const ten = mails(mail("Cara")).slice(3);
  check(ten.length === 1 && /10:00\sAM$/.test(ten[0].subject), `three checks at once send one email (${ten.length})`);
  check((await pro.entry("Past"))?.status === "expired" && !(await pro.entry("Ancient")), "requests whose days are over end, and old ones are deleted");
  check((await pro.entry("Cara")).visitor === null, "the visitor code is gone after a day");

  /* ---------- A class that's full ---------- */
  const yoga = await pro.service("yoga", "Yoga", { kind: "group", capacity: 2 });
  // Its own days: a haircut at the same time would close the class.
  const Y = day(6);
  for (const h of [9, 10, 10, 11, 11]) await pro.fill(yoga, at(Y, h));
  const eve = await book(pro, "yoga", at(Y, 9), "Eve");
  const fay = await visitor("Fay");
  await fay.goto(`${BASE}/${pro.slug}/yoga`);
  await fay.locator('button[role="option"]:enabled').first().waitFor();
  const label = new Date(`${Y}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  const fullDay = fay.locator('button[role="option"]', { hasText: new RegExp(`^${Number(Y.slice(8))}$`) });
  if (Y.slice(0, 7) !== day(0).slice(0, 7) && !(await fullDay.isEnabled().catch(() => false))) await fay.getByRole("button", { name: "Next month" }).click();
  await fay.locator(`button[role="option"][aria-label*="full"]`).first().waitFor();
  await fay.locator(`button[role="option"][aria-label*="full"]`).first().click();
  check(await seen(fay.getByTestId("full-time")) && (await fay.getByTestId("full-time").count()) === 3, `a day with only full classes can be opened (${label})`);
  await fay.screenshot({ path: `${SHOTS}/full-class-phone.png`, fullPage: true });
  await fay.getByTestId("full-time").first().getByRole("button", { name: "Tell me" }).click();
  check(await seen(fay.getByTestId("waitlist-what")) && !(await fay.getByLabel("First day").count()), "a full class asks for no days");
  await ask(fay, "Fay");
  check(await joined(fay), "and can be waited for");
  await until(() => mails(mail("Fay"))[0]);
  await cancel(eve);
  const place = await until(() => mails(mail("Fay"))[1]);
  check(/^A place opened: Yoga, .*9:00\sAM$/.test(place?.subject ?? ""), `a cancelled seat tells them (${place?.subject})`);
  await fay.goto(link(place, `/${pro.slug}/yoga?`));
  await fay.getByRole("button", { name: "Confirm booking" }).click();
  check(await fay.waitForURL("**/b/**", { timeout: 20000 }).then(() => true, () => false), "and they can book it");
  const full = await fetch(`${BASE}/api/availability?b=${pro.slug}&s=yoga&from=${Y}&days=1`).then((r) => r.json());
  check(full.days[0].slots.length === 3 && full.days[0].slots.every((s) => s.seatsLeft === 0), "full classes are listed with no seats left");

  /* ---------- Limits ---------- */
  for (let i = 0; i < 5; i++) await old("Gus", day(20 + i));
  const gus = await visitor("Gus");
  await openForm(gus, pro, "cut");
  await ask(gus, "Gus", { from: D, to: D, part: "Evening" });
  check(await seen(gus.getByText(/several open requests/)), "a sixth open request is refused, with the reason");
  check((await gus.locator("#wait-name").inputValue()) === "Gus" && (await gus.getByLabel("First day").inputValue()) === D, "and what they typed stays");

  /* ---------- The owner ---------- */
  const o = await signedIn(pro.owner);
  await o.goto(`${BASE}/app/waitlist`);
  check(await seen(o.getByTestId("waitlist-rows")) && (await o.getByTestId("waitlist-row").count()) === 7, "the owner sees who is waiting");
  check(await seen(o.getByTestId("waitlist-booked").getByText("2 booked from the list")), "and how many booked from the list");
  await o.screenshot({ path: `${SHOTS}/owner-desktop.png`, fullPage: true });
  await o.setViewportSize({ width: 390, height: 840 });
  await o.screenshot({ path: `${SHOTS}/owner-phone.png` });
  check((await o.evaluate(() => document.documentElement.scrollWidth)) <= 390, "it fits a phone");
  await o.setViewportSize({ width: 1280, height: 900 });
  await o.goto(`${BASE}/app/settings/hours`);
  const special = o.locator("form", { has: o.getByLabel("Opens", { exact: true }) }).filter({ has: o.getByLabel("Note") });
  await special.getByLabel("Date").fill(D);
  await special.getByLabel("Opens", { exact: true }).fill("09:00");
  await special.getByLabel("Closes", { exact: true }).fill("14:00");
  await special.getByRole("button", { name: "Add" }).click();
  const later = await until(() => mails(mail("Dan"))[1]);
  check(/New times|12:00\sPM|1:00\sPM/.test(`${later?.subject} ${later?.text}`), `longer hours reach Dan, who wanted an afternoon (${later?.subject})`);
  await dan.goto(link(later, "/w/"));
  check(await seen(dan.getByTestId("waitlist-times")), "his page lists them");
  await dan.getByRole("button", { name: "Leave the waiting list" }).click();
  check(await seen(dan.getByRole("heading", { name: "You’re no longer on the list" })), "he can leave the list");
  const gone = (await sql`select * from waitlist_entries where business_id = ${pro.id} and status = 'left'`)[0];
  check(gone && !gone.name && !gone.email && !gone.phone, "and his details are deleted from it");

  await o.goto(`${BASE}/app/waitlist`);
  o.on("dialog", (d) => d.accept());
  const caraItem = o.getByTestId("waitlist-row").filter({ hasText: "Cara" });
  await caraItem.getByRole("button", { name: "Remove" }).click();
  check(!!(await until(async () => (await sql`select status from waitlist_entries where id = ${caraRow.id}`)[0].status === "removed")), "the owner can remove someone");
  await cara.goto(link(mails(mail("Cara"))[0], "/w/"));
  check(await seen(cara.getByText("Corner Studio closed this request.")), "and their page says so");
  check(!(await o.getByRole("link", { name: "Book them in" }).count()), "booking someone in from the list needs Team");
  await o.getByTestId("waitlist-services").locator("li", { hasText: "Haircut" }).getByRole("button", { name: "Turn off" }).click();
  await until(async () => !(await sql`select waitlist from services where id = ${cut}`)[0].waitlist);
  await cara.goto(`${BASE}/${pro.slug}/cut`);
  await cara.locator('button[role="option"]:enabled').first().waitFor();
  check(!(await cara.getByRole("button", { name: /waiting list/ }).count()), "turned off for a service, clients no longer see it there");
  await o.goto(`${BASE}/app/services/${cut}`);
  const box = o.getByTestId("waitlist-switch").getByRole("checkbox");
  check(!(await box.isChecked()), "the service's own settings show it's off");
  await box.check();
  await o.getByRole("button", { name: "Save changes" }).click();
  await o.waitForURL("**/app/services");
  check((await sql`select waitlist from services where id = ${cut}`)[0].waitlist === true, "and turn it back on");
  const data = await (await o.request.get(`${BASE}/app/settings/export`)).json();
  check(data.waitingList?.length > 0 && !JSON.stringify(data.waitingList).includes(benRow.token), "the data export has the list, without private links");

  /* ---------- Team: one person's times, and booking someone in ---------- */
  const team = await business("team", "business");
  const [anna] = await sql`insert into staff (business_id, name, sort_order) values (${team.id}, 'Anna', 1) returning id`;
  await sql`insert into staff (business_id, name, sort_order) values (${team.id}, 'Bo', 2)`;
  const colour = await team.service("colour", "Colour", { waitlist: false });
  for (const h of [9, 10]) await team.fill(colour, at(D, h), anna.id);
  const t = await signedIn(team.owner);
  await t.goto(`${BASE}/app/waitlist`);
  await t.screenshot({ path: `${SHOTS}/owner-empty-desktop.png`, fullPage: true });
  await t.getByRole("button", { name: "Turn on for all my services" }).click();
  check(await seen(t.getByText("Nobody is waiting.")), "one button turns it on for every service");
  const hal = await visitor("Hal");
  const booked = await book(team, `colour`, at(D, 11), "Ida");
  // Ida's booking went to one of the two: give it to Anna, so that Anna's day is full.
  await sql`update bookings set staff_id = ${anna.id} where business_id = ${team.id} and start_at = ${at(D, 11)}`;
  await hal.goto(`${BASE}/${team.slug}/colour?staff=${anna.id}`);
  await hal.getByRole("button", { name: /Join the waiting list/ }).first().click();
  check(await seen(hal.getByTestId("waitlist-what").getByText("With Anna")), "waiting for one person says who");
  await hal.locator("#wait-phone").fill("07400 123456");
  await ask(hal, "Hal", { from: D, to: D });
  check(await joined(hal), "her day is full, though Bo is free");
  await cancel(booked);
  const annas = await until(() => mails(mail("Hal"))[1]);
  check(!!annas && link(annas, "/colour?").includes(`staff=${anna.id}`), "the time that opens is booked with her");
  await t.goto(`${BASE}/app/waitlist`);
  await t.getByRole("link", { name: "Book them in" }).click();
  await t.waitForURL("**/app/bookings/new?waiting=*");
  check(await seen(t.getByTestId("from-waitlist")) && (await t.getByLabel("Client name").inputValue()) === "Hal" && (await t.getByLabel("Mobile number").inputValue()) === "+447400123456", "the front desk form is filled in for them");
  await t.screenshot({ path: `${SHOTS}/desk-desktop.png`, fullPage: true });
  check((await t.getByLabel("Date").inputValue()) === D, "on the first day they asked for");
  await t.getByLabel("Date").fill(day(9));
  await t.getByLabel("Time").fill("10:00");
  await t.getByRole("main").getByRole("button", { name: /Add booking|Save|Book/ }).first().click();
  check(!!(await until(async () => (await team.entry("Hal")).status === "booked")), "booking them in on any day takes them off the list");

  /* ---------- Free ---------- */
  const free = await business("free", "free");
  const chat = await free.service("chat", "Chat");
  const jo = await visitor("Jo");
  await jo.goto(`${BASE}/${free.slug}/chat`);
  await jo.locator('button[role="option"]:enabled').first().waitFor();
  check(!(await jo.getByRole("button", { name: /waiting list/ }).count()), "a Free page has no waiting list");
  const f = await signedIn(free.owner);
  await f.goto(`${BASE}/app/waitlist`);
  check(await seen(f.getByText("Available on Pro and Team.")), "and its owner is told which plans have it");
  await f.goto(`${BASE}/app/services/${chat}`);
  check(await f.getByTestId("waitlist-switch").getByRole("checkbox").isDisabled(), "the switch on a service is locked");

  await browser.close();
  await sql.end();
  if (errors.length) {
    console.error(`\n${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nWaiting list E2E passed");
})().catch(async (e) => {
  console.error(e);
  if (errors.length) console.error(errors.join("\n"));
  process.exit(1);
});
