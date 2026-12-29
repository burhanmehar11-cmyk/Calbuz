/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for classes and connected calendars, with the providers mocked, against a running server on a
 * LOCAL database. The mock calendars act like real ones: an event that CalBuz adds makes that time busy.
 *
 *   npm run build
 *   INTEGRATIONS_MOCK=1 INTEGRATIONS_KEY=$(openssl rand -base64 32) \
 *   INTEGRATIONS_MOCK_FILE=/tmp/integrations.jsonl npm start > /tmp/server.log 2>&1
 *   INTEGRATIONS_MOCK_FILE=/tmp/integrations.jsonl SERVER_LOG=/tmp/server.log \
 *   BASE_URL=http://localhost:3000 npm run test:e2e:classes
 */
require("dotenv/config");
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const MOCK = process.env.INTEGRATIONS_MOCK_FILE;
const SERVER_LOG = process.env.SERVER_LOG;
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!MOCK) {
  console.error("Set INTEGRATIONS_MOCK_FILE (the same file as the server's).");
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL, { max: 2 });
const errors = [];
const check = (cond, msg) => {
  if (!cond) errors.push(msg);
  console.log(cond ? "ok:" : "FAIL:", msg);
};
async function until(fn, timeout = 25000) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 250));
  }
}
const calls = () =>
  fs
    .readFileSync(MOCK, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));

(async () => {
  const stamp = Date.now().toString(36);
  const slug = `e2e-class-${stamp}`;
  /* ---------- Two teachers, open all day: Ana's own Google Calendar, an Outlook calendar for the whole business, Zoom ---------- */
  const [user] = await sql`insert into users (email, name) values (${`class.${stamp}@example.com`}, 'Owner Class') returning id`;
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days)
    values ('business', ${user.id}, ${slug}, 'Class Studio', 'UTC', 'GB', 'GBP', 'email', 0, 30, false, 30) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 0, 1440)`;
  const [ana] = await sql`insert into staff (business_id, name, sort_order) values (${biz.id}, 'Ana', 1) returning id`;
  const [ben] = await sql`insert into staff (business_id, name, sort_order) values (${biz.id}, 'Ben', 2) returning id`;
  const service = async (path, name, kind, place, people) => {
    const [s] = await sql`
      insert into services (business_id, slug, name, kind, capacity, duration_minutes, price_minor, deposit_minor, location_kind)
      values (${biz.id}, ${path}, ${name}, ${kind}, ${kind === "group" ? 4 : 1}, 60, 0, 0, ${place}) returning id`;
    for (const id of people) await sql`insert into service_staff (service_id, staff_id) values (${s.id}, ${id})`;
    return s.id;
  };
  await service("yoga", "Yoga", "group", "google_meet", [ana.id]);
  await service("webinar", "Webinar", "group", "zoom", [ana.id]);
  await service("talk", "Talk", "group", "teams", [ana.id]);
  const spinId = await service("spin", "Spin", "group", "in_person", [ana.id, ben.id]);
  await service("visit", "Visit", "one_on_one", "in_person", [ana.id, ben.id]);
  const connect = (provider, staffId) => sql`
    insert into integration_connections (business_id, provider, staff_id, account_label, external_account_id)
    values (${biz.id}, ${provider}, ${staffId}, ${provider}, ${`${provider}-${stamp}`})`;

  // Weekdays ahead, each used by one part of this test.
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const at = (n, hour) => `${day(n)}T${String(hour).padStart(2, "0")}:00:00.000Z`;
  // Busy times are kept for a minute per range asked, so each look asks for one more day.
  let look = 1;
  async function seats(path, start, more = "") {
    look = look >= 31 ? 2 : look + 1;
    const res = await fetch(`${BASE}/api/availability?b=${slug}&s=${path}&from=${start.slice(0, 10)}&days=${look}${more}`);
    const { days } = await res.json();
    return days.flatMap((d) => d.slots).find((s) => s.start === start)?.seatsLeft ?? 0;
  }

  const browser = await chromium.launch();
  /** A client's booking form for one time, filled in and ready to send. */
  async function form(path, start, name) {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 840 }, timezoneId: "UTC" })).newPage();
    page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
    const mail = `${name.split(" ")[0].toLowerCase()}.${stamp}@example.com`;
    await page.goto(`${BASE}/${slug}/${path}?start=${encodeURIComponent(start)}`);
    const next = page.getByRole("button", { name: "Continue" });
    const field = page.getByLabel("Your name");
    await next.or(field).first().waitFor();
    if (await next.isVisible()) await next.click();
    await field.fill(name);
    await page.locator("#email").fill(mail);
    return { page, mail, name };
  }
  async function send({ page, mail, name }) {
    await page.getByRole("button", { name: "Confirm booking" }).click();
    await page.waitForURL("**/b/**", { timeout: 20000 });
    const token = new URL(page.url()).pathname.split("/")[2];
    const row = async () => (await sql`select * from bookings where manage_token = ${token}`)[0];
    const synced = await until(async () => {
      const b = await row();
      return b.integrations_synced_at ? b : null;
    }, 40000);
    return { page, mail, name, token, row, first: synced ?? (await row()) };
  }
  const book = async (path, start, name) => send(await form(path, start, name));
  async function cancel(b) {
    await b.page.goto(`${BASE}/b/${b.token}`);
    await b.page.getByRole("button", { name: "Cancel booking" }).click();
    await b.page.getByRole("button", { name: "Yes, cancel" }).click();
    await until(async () => (await sql`select count(*)::int n from booking_calendar_events where booking_id = ${b.first.id}`)[0].n === 0);
  }
  /** The owner takes a booking at the desk, with whoever is free. */
  async function desk(serviceId, start, name) {
    const token = crypto.randomBytes(32).toString("base64url");
    await sql`insert into sessions (id, user_id, expires_at, auth_method)
              values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "UTC" });
    await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    await page.goto(`${BASE}/app/bookings/new`);
    await page.getByLabel("Client name").fill(name);
    await page.getByLabel("Mobile number").fill("07400 123457");
    await page.getByLabel("Service").selectOption(serviceId);
    await page.getByLabel("Date").fill(start.slice(0, 10));
    await page.getByLabel("Time").fill(start.slice(11, 16));
    await page.getByRole("main").getByRole("button", { name: /Add booking|Save|Book/ }).first().click();
    const row = () => sql`select b.* from bookings b join clients c on c.id = b.client_id where b.business_id = ${biz.id} and c.name = ${name}`.then((r) => r[0]);
    return until(async () => {
      const b = await row();
      return b?.integrations_synced_at ? b : null;
    });
  }
  const events = (name, start) => calls().filter((l) => l.type === "event_created" && l.title.startsWith(name) && l.start === start);
  /** What an event says now: its title and text after every change, or null once it's deleted. */
  const now = (id) => {
    const lines = calls().filter((l) => l.id === id);
    if (!lines.length || lines.some((l) => l.type === "event_deleted")) return null;
    return lines.reduce((all, l) => ({ title: l.title ?? all.title, text: l.description ?? all.text }), {});
  };
  const says = (id, title) => until(() => now(id)?.title === title, 8000);

  try {
    /* ---------- Someone books before any calendar is connected ---------- */
    const later = at(8, 10);
    const lena = await book("spin", later, "Lena Before");
    await connect("google_calendar", ana.id);
    await connect("outlook_calendar", null);
    await connect("zoom", null);
    const max = await book("spin", later, "Max After");
    const [spinning] = events("Spin", later);
    check(max.first.staff_id === lena.first.staff_id && now(spinning?.id)?.title === "Spin (2 booked)", "a calendar connected later counts everyone in the class");

    /* ---------- An online class: seats stay open, one link, one event ---------- */
    const yoga = at(3, 10);
    check((await seats("yoga", yoga)) === 4, "the class starts with four seats");
    const mia = await book("yoga", yoga, "Mia First");
    check((await seats("yoga", yoga)) === 3, "after the first booking the other three seats can still be booked");
    const both = await Promise.all([form("yoga", yoga, "Noor Second"), form("yoga", yoga, "Omar Third")]);
    const [noor, omar] = await Promise.all(both.map(send));
    check(/^https:\/\/meet\.google\.com\//.test(mia.first.meeting_url || ""), "the first client gets a Meet link");
    check([noor, omar].every((b) => b.first.meeting_url === mia.first.meeting_url), "everyone in the class gets the same link");
    if (SERVER_LOG) {
      const mailed = await until(() => {
        const log = fs.readFileSync(SERVER_LOG, "utf8");
        return [mia, noor, omar].every(({ mail }) => {
          const i = log.indexOf(`[email] to=${mail}`);
          return i >= 0 && log.slice(i, i + 4000).includes(mia.first.meeting_url);
        });
      }, 8000);
      check(mailed, "each confirmation email has it");
    }
    const [google] = events("Yoga", yoga).filter((e) => e.provider === "google_calendar");
    const [outlook] = events("Yoga", yoga).filter((e) => e.provider === "outlook_calendar");
    check(events("Yoga", yoga).length === 2, `the class is one event in each calendar (${events("Yoga", yoga).length} made)`);
    check(await says(google?.id, "Yoga (3 booked)"), `the event counts who's coming (${now(google?.id)?.title})`);
    check(await until(() => ["Mia First", "Noor Second", "Omar Third"].every((n) => now(outlook?.id)?.text.includes(n)), 8000), "and lists them");

    /* ---------- People leave: the class goes on without them ---------- */
    await cancel(mia);
    check(await says(google.id, "Yoga (2 booked)"), "when the first client cancels, the class and its meeting stay");
    check(!now(google.id)?.text.includes("Mia First"), "and their name goes from the event");
    check((await noor.row()).meeting_url === mia.first.meeting_url, "the others keep their link");
    check((await seats("yoga", yoga)) === 2, "the seat opens up again");

    await noor.page.goto(`${BASE}/b/${noor.token}/reschedule`);
    await noor.page.locator("button:not([disabled])", { hasText: /^\d{1,2}:\d{2}/ }).first().click();
    await noor.page.getByRole("button", { name: "Continue" }).click();
    await noor.page.getByRole("button", { name: "Confirm new time" }).click();
    await noor.page.waitForURL("**?moved=1", { timeout: 15000 });
    const moved = await until(async () => {
      const b = await noor.row();
      return b.integrations_synced_at && b.meeting_url ? b : null;
    });
    check(!!moved && moved.meeting_url !== mia.first.meeting_url, "a client who moves to another class gets that class's link");
    check(await says(google.id, "Yoga (1 booked)"), "and leaves the first class's event");
    check(events("Yoga", moved.start_at.toISOString()).length === 2, "the other class has its own event");
    await cancel(omar);
    check(await until(() => now(google.id) === null && now(outlook.id) === null, 8000), "the last one out takes the event with them");

    /* ---------- Zoom: two people take an empty class at the same moment ---------- */
    const webinar = at(4, 10);
    const pair = await Promise.all([form("webinar", webinar, "Pia Zoom"), form("webinar", webinar, "Quin Zoom")]);
    const [pia, quin] = await Promise.all(pair.map(send));
    const meetings = () => calls().filter((l) => l.type === "meeting_created" && l.start === webinar);
    check(meetings().length === 1, `one Zoom meeting for the class (${meetings().length} made)`);
    check(!!pia.first.meeting_url && pia.first.meeting_url === quin.first.meeting_url, "both have its link");
    check(meetings()[0]?.topic === "Webinar with Ana", `its name doesn't tell the others who booked (${meetings()[0]?.topic})`);
    const ended = () => calls().some((l) => l.type === "meeting_deleted" && l.id === meetings()[0].id);
    const owner = [pia, quin].find((b) => b.first.meeting_external_id === meetings()[0]?.id) ?? pia;
    await cancel(owner);
    await new Promise((r) => setTimeout(r, 1500));
    check(!ended(), "one of them cancels and the meeting stays");
    await cancel(owner === pia ? quin : pia);
    check(await until(ended, 8000), "it's deleted when nobody is left");

    /* ---------- Teams: the event's own text holds the meeting, so only its title changes ---------- */
    const talk = at(5, 10);
    const rosa = await book("talk", talk, "Rosa Teams");
    const sam = await book("talk", talk, "Sam Teams");
    check(/^https:\/\/teams\.microsoft\.com\//.test(rosa.first.meeting_url || "") && sam.first.meeting_url === rosa.first.meeting_url, "a Teams class has one link too");
    const [teams] = events("Talk", talk).filter((e) => e.provider === "outlook_calendar");
    check(await says(teams?.id, "Talk (2 booked)"), "its event counts who's coming");
    check(!calls().some((l) => l.id === teams?.id && l.type === "event_updated" && l.description), "without touching the text, where Outlook keeps the meeting");

    /* ---------- Two teachers: a class fills up before a second one starts ---------- */
    const spin = at(6, 10);
    const tess = await book("spin", spin, "Tess Spin");
    const uma = await book("spin", spin, "Uma Spin");
    check(tess.first.staff_id === uma.first.staff_id, "the second client joins the class that's on");
    const walkIn = await desk(spinId, spin, "Vic Desk");
    check(walkIn?.staff_id === tess.first.staff_id, "and so does someone booked at the desk");
    check(await says(events("Spin", spin)[0]?.id, "Spin (3 booked)"), "who shows in the calendar too");

    /* ---------- A calendar for the whole business: one person's booking doesn't close the other's time ---------- */
    const visit = at(7, 10);
    const vera = await book("visit", visit, "Vera Visit");
    const free = vera.first.staff_id === ana.id ? ben.id : ana.id;
    check((await seats("visit", visit, `&staff=${free}`)) === 1, "the other person can still be booked at that time");
    check((await seats("visit", visit, `&staff=${vera.first.staff_id}`)) === 0, "the one with the booking can't");
    const next = await book("visit", at(7, 11), "Wim Visit");
    const overlap = `${day(7)}T10:30:00.000Z`;
    check((await seats("visit", overlap, `&reschedule=${vera.token}`)) === 1 || next.first.staff_id === vera.first.staff_id, "a client can move to a time that overlaps their own");

    /* ---------- What the owner puts in the calendar still counts ---------- */
    const busy = at(9, 10);
    fs.appendFileSync(MOCK, JSON.stringify({ type: "busy", provider: "google_calendar", start: busy, end: at(9, 12) }) + "\n");
    check((await seats("yoga", busy)) === 0 && (await seats("yoga", at(9, 11))) === 0, "a class isn't offered when the calendar is busy");
    check((await seats("yoga", at(9, 12))) === 4, "and is offered right after");
    const early = await book("yoga", at(9, 9), "Xan Early");
    check((await seats("yoga", at(9, 9))) === 3 && (await seats("yoga", busy)) === 0, "its own event next to a busy time doesn't close the class, or open the busy time");
    check(!!early.first.meeting_url, "and has a link");
  } catch (e) {
    errors.push(e.message);
    console.log("FAIL:", e.message);
  } finally {
    await browser.close();
    await sql.end();
  }
  console.log(errors.length ? `\n${errors.length} problem(s)` : "\nClasses and calendars: all good.");
  process.exit(errors.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
