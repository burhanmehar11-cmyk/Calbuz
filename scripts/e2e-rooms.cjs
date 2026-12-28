/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for rooms and equipment, against a running server on a LOCAL database. Emails are read from its log.
 *
 *   npm run build
 *   CRON_SECRET=e2e-cron npm start > /tmp/server.log 2>&1
 *   SERVER_LOG=/tmp/server.log BASE_URL=http://localhost:3000 npm run test:e2e:rooms
 *
 * Screenshots go to ./e2e-shots/rooms (or $SHOTS_DIR/rooms).
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SERVER_LOG = process.env.SERVER_LOG;
const SHOTS = `${process.env.SHOTS_DIR || "e2e-shots"}/rooms`;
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
const mails = (to) =>
  fs
    .readFileSync(SERVER_LOG, "utf8")
    .split("[email] to=")
    .slice(1)
    .filter((m) => m.startsWith(`${to} `))
    .map((m) => (m.match(/subject="([^"]*)"/) || [])[1]);

(async () => {
  const stamp = Date.now().toString(36);
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const at = (n, hour) => `${day(n)}T${String(hour).padStart(2, "0")}:00:00.000Z`;
  const mail = (name) => `${name.toLowerCase()}.${stamp}@example.com`;

  /** Open 9 to 12 every day, a time every hour. */
  async function business(name, plan) {
    const [user] = await sql`insert into users (email, name) values (${mail(`owner-${name}`)}, 'Owner Room') returning id`;
    const row = {
      plan, owner_id: user.id, slug: `e2e-room-${name}-${stamp}`, name: "Calm Rooms", timezone: "UTC", country: "GB", currency: "GBP", contact_mode: "email",
      min_notice_minutes: 0, slot_increment_minutes: 60, friday_break_enabled: false, booking_window_days: 30,
    };
    const [b] = await sql`insert into businesses ${sql(row)} returning id`;
    for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${b.id}, ${d}, 540, 720)`;
    const service = async (path, title, over = {}) => {
      const s = { business_id: b.id, slug: path, name: title, kind: "one_on_one", capacity: 1, duration_minutes: 60, price_minor: 5000, deposit_minor: 0, ...over };
      return (await sql`insert into services ${sql(s)} returning id`)[0].id;
    };
    const person = async (who, order) => (await sql`insert into staff (business_id, name, slug, sort_order) values (${b.id}, ${who}, ${who.toLowerCase()}, ${order}) returning id`)[0].id;
    const last = async () => (await sql`select b.*, c.email from bookings b join clients c on c.id = b.client_id where b.business_id = ${b.id} order by b.code desc limit 1`)[0];
    return { id: b.id, slug: row.slug, owner: user.id, service, person, last };
  }

  const browser = await chromium.launch();
  const watch = (page, who) => {
    page.setDefaultTimeout(12000);
    page.on("dialog", (d) => d.accept());
    page.on("pageerror", (e) => errors.push(`${who} pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
    return page;
  };
  const visitor = async (who) => watch(await (await browser.newContext({ timezoneId: "UTC", ...devices["iPhone 13"] })).newPage(), who);
  async function signedIn(userId, device = { viewport: { width: 1280, height: 900 } }) {
    const secret = crypto.randomBytes(32).toString("base64url");
    await sql`insert into sessions (id, user_id, expires_at, auth_method) values (${crypto.createHash("sha256").update(secret).digest("hex")}, ${userId}, now() + interval '1 day', 'password')`;
    const ctx = await browser.newContext({ ...device, timezoneId: "UTC" });
    await ctx.addCookies([{ name: "calbuz_session", value: secret, url: BASE, httpOnly: true, sameSite: "Lax" }]);
    return watch(await ctx.newPage(), "owner");
  }

  try {
    const spa = await business("spa", "business");
    const [massage, facial, talk] = [await spa.service("massage", "Massage"), await spa.service("facial", "Facial", { waitlist: true }), await spa.service("talk", "Consultation")];
    await spa.person("Sara", 1);
    await spa.person("Omar", 2);
    const client = await visitor("client");
    const open = async (path, n) =>
      (await (await client.request.get(`${BASE}/api/availability?b=${spa.slug}&s=${path}&from=${day(n)}&days=1`)).json()).days[0].slots.map((s) => s.start.slice(11, 16)).join();
    /** Opens the details page for one time and fills it in. */
    async function details(page, path, n, hour, who) {
      await page.goto(`${BASE}/${spa.slug}/${path}?start=${at(n, hour)}`);
      await page.locator("#name").fill(who);
      await page.locator("#email").fill(mail(who));
    }
    const confirm = (page) => page.getByRole("button", { name: "Confirm booking" }).click();
    async function book(page, path, n, hour, who) {
      await details(page, path, n, hour, who);
      await confirm(page);
      await page.waitForURL("**/b/**");
      return spa.last();
    }

    /* ---------- The owner adds a room ---------- */
    const owner = await signedIn(spa.owner);
    await owner.goto(`${BASE}/app/services/${facial}`);
    check(await seen(owner.getByText("Share one room or machine between services?")), "the service form points to rooms when there are none");
    await owner.goto(`${BASE}/app/rooms`);
    const form = owner.getByTestId("add-room");
    await form.getByLabel("Name").fill("Treatment room");
    await form.getByText("Massage", { exact: true }).click();
    await form.getByText("Facial", { exact: true }).click();
    check((await form.getByLabel("Facial needs how many").count()) === 0, "with one of them, nothing asks how many");
    await form.getByRole("button", { name: "Add", exact: true }).click();
    const room = owner.getByTestId("room").filter({ hasText: "Treatment room" });
    check(await seen(room.getByText("Needed for Facial, Massage")), "a room is added with the services that need it");
    check((await form.getByLabel("Name").inputValue()) === "" && (await form.locator("input[name=needs]:checked").count()) === 0, "and the form is empty for the next");

    /* ---------- One room, two people ---------- */
    check((await open("facial", 3)) === "09:00,10:00,11:00", "with the room free every time is open");
    const ann = await book(client, "massage", 3, 10, "Ann");
    check((await open("facial", 3)) === "09:00,11:00" && (await open("massage", 3)) === "09:00,11:00", "while it's in use nobody else can book it, though a colleague is free");
    check((await open("talk", 3)) === "09:00,10:00,11:00", "a service that doesn't need it stays open");
    await client.goto(`${BASE}/${spa.slug}/facial?start=${at(3, 10)}`);
    check((await seen(client.getByTestId("times"))) && (await client.getByTestId("booking-summary").count()) === 0, "a link to a taken time shows the other times");

    // Two clients at the last step, different services and people: one room.
    const [bo, cy] = [await visitor("bo"), await visitor("cy")];
    await details(bo, "massage", 3, 9, "Bo");
    await details(cy, "facial", 3, 9, "Cy");
    await confirm(bo);
    await bo.waitForURL("**/b/**");
    await confirm(cy);
    check(await seen(cy.getByText("Someone just took that time")), "the second of two at once is told");
    const atNine = await sql`select id from bookings where business_id = ${spa.id} and start_at = ${at(3, 9)}`;
    check(atNine.length === 1, "and isn't booked");

    /* ---------- The front desk ---------- */
    await owner.goto(`${BASE}/app/bookings/new?date=${day(3)}`);
    await owner.getByLabel("Client name").fill("Dora");
    await owner.locator("#email").fill(mail("dora"));
    await owner.locator("#serviceId").selectOption({ label: "Facial (60 min)" });
    await owner.getByLabel("Time").fill("10:30");
    await owner.getByRole("button", { name: "Book it" }).click();
    check(await seen(owner.getByText("Treatment room is in use then. Please choose another time.")), "the front desk is told which room is in use");
    await owner.locator("#serviceId").selectOption({ label: "Consultation (60 min)" });
    await owner.getByLabel("Time").fill("10:30");
    await owner.getByRole("button", { name: "Book it" }).click();
    await owner.waitForURL("**booked=**");
    const dora = await spa.last();
    check(dora.service_id === talk, "and can book something that doesn't need it");
    await sql`update bookings set status = 'cancelled' where id = ${dora.id}`;

    /* ---------- What's in use ---------- */
    await owner.goto(`${BASE}/app/rooms?date=${day(3)}`);
    await owner.getByTestId("room-day").getByText("Ann").waitFor();
    const inUse = await owner.getByTestId("room-day").innerText();
    check(/9:00 AM – 10:00 AM/.test(inUse) && /10:00 AM – 11:00 AM\s+Massage with (Sara|Omar)\s+Ann/.test(inUse) && !inUse.includes("Consultation"), "the owner sees who is in it that day");
    await owner.screenshot({ path: `${SHOTS}/rooms-desktop.png`, fullPage: true });
    await owner.getByRole("link", { name: "The day after" }).click();
    check(await seen(owner.getByTestId("room-day").getByText("Free all day")), "and when it's free");

    /* ---------- A second one opens times for people who wait ---------- */
    const [filler] = await sql`insert into clients (business_id, name, email) values (${spa.id}, 'Filler', ${mail("filler")}) returning id`;
    const [{ id: sara }] = await sql`select id from staff where business_id = ${spa.id} and name = 'Sara'`;
    const fill = (serviceId, n, hour, hours = 1) => sql`insert into bookings (business_id, service_id, staff_id, client_id, code, manage_token, start_at, end_at, status, source, confirmation_email_at, owner_notified_at)
      values (${spa.id}, ${serviceId}, ${sara}, ${filler.id}, (select max(code) + 1 from bookings where business_id = ${spa.id}), ${crypto.randomBytes(18).toString("base64url")}, ${at(n, hour)}, ${at(n, hour + hours)}, 'confirmed', 'phone', now(), now())`;
    await fill(massage, 5, 9, 3);
    const wes = await visitor("wes");
    await wes.goto(`${BASE}/${spa.slug}/facial`);
    await wes.getByRole("button", { name: /Join the waiting list/ }).first().click();
    await wes.getByLabel("First day").fill(day(5));
    await wes.getByLabel("Last day").fill(day(5));
    await wes.locator("#wait-name").fill("Wes");
    await wes.locator("#wait-email").fill(mail("wes"));
    await wes.getByRole("button", { name: "Join the waiting list", exact: true }).click();
    check(await seen(wes.getByTestId("waitlist-joined")), "someone waits for a day when the room is full");
    await owner.goto(`${BASE}/app/rooms`);
    await room.getByText("Change").click();
    const edit = room.getByTestId("edit-room");
    await edit.getByLabel("How many do you have?").fill("2");
    check((await edit.getByLabel("Facial needs how many").inputValue()) === "1", "with two, it asks how many a visit needs");
    await owner.screenshot({ path: `${SHOTS}/change-desktop.png`, fullPage: true });
    await edit.getByRole("button", { name: "Save" }).click();
    check(await seen(room.getByText("2 of them")), "the owner can add another");
    check((await open("facial", 3)) === "09:00,10:00,11:00", "and more visits fit");
    check(await until(() => mails(mail("wes")).find((s) => s?.startsWith("New times for Facial"))), "people on the waiting list hear about it");

    // A visit that needs both.
    await room.getByText("Change").click();
    await edit.getByLabel("Facial needs how many").fill("2");
    await edit.getByRole("button", { name: "Save" }).click();
    check(await seen(room.getByText("Needed for Facial (2), Massage")), "a visit can need more than one");
    check((await open("facial", 3)) === "11:00" && (await open("massage", 3)) === "09:00,10:00,11:00", "it's open only when enough are free");

    /* ---------- Classes ---------- */
    const yoga = await spa.service("yoga", "Yoga", { kind: "group", capacity: 3 });
    await spa.service("pilates", "Pilates", { kind: "group", capacity: 3 });
    await owner.goto(`${BASE}/app/rooms`);
    await form.getByLabel("Name").fill("Studio");
    await form.getByText("Yoga", { exact: true }).click();
    await form.getByText("Pilates", { exact: true }).click();
    await form.getByRole("button", { name: "Add", exact: true }).click();
    await owner.getByTestId("room").filter({ hasText: "Studio" }).waitFor();
    const one = await book(client, "yoga", 6, 9, "Yara");
    check((await open("pilates", 6)) === "10:00,11:00", "a class takes its room");
    const two = await book(client, "yoga", 6, 9, "Yusuf");
    check(two.service_id === yoga && two.staff_id === one.staff_id && +two.start_at === +one.start_at, "and others can still join it");
    await owner.goto(`${BASE}/app/rooms?date=${day(6)}`);
    check(await seen(owner.getByTestId("room-day").getByText("2 booked")), "the owner sees one class with two people");

    /* ---------- Moving ---------- */
    await client.goto(`${BASE}/b/${ann.manage_token}`);
    await client.getByTestId("reschedule").click();
    await client.waitForURL("**/reschedule");
    await client.getByRole("button", { name: /^11:00/ }).first().click();
    await client.getByRole("button", { name: "Continue" }).click();
    await client.getByRole("button", { name: "Confirm new time" }).click();
    await client.waitForURL("**moved=1");
    const [moved] = await sql`select start_at from bookings where id = ${ann.id}`;
    const there = Math.round((Date.parse(moved.start_at.toISOString().slice(0, 10)) - Date.parse(day(0))) / 86400000);
    check(there !== 3 && (await open("facial", 3)) === "10:00,11:00" && !(await open("facial", there)).includes("11:00"), "a moved visit takes the room with it");

    /* ---------- In the service form ---------- */
    await owner.goto(`${BASE}/app/services/${facial}`);
    const needs = owner.getByRole("group", { name: "Rooms and equipment" });
    await needs.scrollIntoViewIfNeeded();
    check((await needs.getByLabel("Treatment room", { exact: true }).isChecked()) && (await needs.getByLabel("Treatment room needs how many").inputValue()) === "2" && !(await needs.getByLabel("Studio").isChecked()), "the service form shows what it needs");
    await owner.screenshot({ path: `${SHOTS}/service-desktop.png` });
    await needs.getByLabel("Treatment room needs how many").fill("1");
    await needs.getByText("Studio", { exact: true }).click();
    await owner.getByRole("button", { name: "Save changes" }).click();
    await owner.waitForURL("**/app/services");
    const saved = await sql`select r.name, n.needed from service_rooms n join rooms r on r.id = n.room_id where n.service_id = ${facial} order by r.name`;
    check(saved.map((n) => `${n.name} ${n.needed}`).join() === "Studio 1,Treatment room 1", "and changes it");

    const file = await (await owner.request.get(`${BASE}/app/settings/export`)).json();
    check(file.rooms.length === 2 && file.rooms[1].quantity === 2 && file.rooms[1].neededFor.some((x) => x.service === "Facial"), "the data export has rooms");

    /* ---------- On a phone, and gone ---------- */
    const phone = await signedIn(spa.owner, devices["iPhone 13"]);
    await phone.goto(`${BASE}/app/rooms?date=${day(3)}`);
    await phone.getByTestId("room-day").waitFor();
    check((await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, "the page fits a phone");
    await phone.screenshot({ path: `${SHOTS}/rooms-phone.png`, fullPage: true });

    await sql`update rooms set quantity = 1 where business_id = ${spa.id}`;
    check((await open("massage", 3)) === "10:00,11:00", "(one room again: it's in use at 9)");
    await sql`update businesses set plan = 'starter' where id = ${spa.id}`;
    await owner.goto(`${BASE}/app/rooms`);
    check((await seen(owner.getByText("Available on Team."))) && (await owner.getByTestId("rooms").count()) === 0, "rooms come with Team");
    await owner.goto(`${BASE}/app/services/${facial}`);
    await owner.getByRole("button", { name: "Save changes" }).click();
    await owner.waitForURL("**/app/services");
    await sql`update businesses set plan = 'business' where id = ${spa.id}`;
    check((await sql`select 1 from service_rooms where service_id = ${facial}`).length === 2, "and what was set is kept after a downgrade");

    await owner.goto(`${BASE}/app/rooms`);
    await room.getByRole("button", { name: "Remove" }).click();
    await room.waitFor({ state: "detached" });
    check((await open("massage", 3)) === "09:00,10:00,11:00", "without the room, only people count");
    check((await sql`select 1 from bookings where business_id = ${spa.id} and status = 'confirmed'`).length === 5, "and no booking is lost");
  } catch (e) {
    errors.push(e.stack || String(e));
    for (const [i, ctx] of browser.contexts().entries()) for (const page of ctx.pages()) await page.screenshot({ path: `${SHOTS}/failed-${i}.png`, fullPage: true }).catch(() => {});
  }
  await browser.close();
  await sql.end();
  console.log(errors.length ? `\n${errors.length} PROBLEM(S):\n- ${errors.join("\n- ")}` : "\nALL GOOD");
  process.exit(errors.length ? 1 : 0);
})();
