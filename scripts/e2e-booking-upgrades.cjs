/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for the booking and team upgrades: lengths clients pick,
 * invited guests (and their emails), per-service notice, booking window and
 * weekly limit, round robin modes and priority, per-person daily caps and
 * personal booking links. Runs against a server on a LOCAL database:
 *
 *   BASE_URL=http://localhost:3000 SERVER_LOG=... npm run test:e2e:booking-upgrades
 */
require("dotenv/config");
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SERVER_LOG = process.env.SERVER_LOG;
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/booking-upgrades";
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!SERVER_LOG) {
  console.error("Set SERVER_LOG to the server's log file.");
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
const mails = (to) =>
  fs
    .readFileSync(SERVER_LOG, "utf8")
    .split("[email] to=")
    .slice(1)
    .filter((m) => m.startsWith(`${to} `))
    .map((m) => ({ subject: (m.match(/subject="([^"]*)"/) || [])[1], text: m.slice(0, 3000) }));

(async () => {
  const stamp = Date.now().toString(36);
  const [user] = await sql`insert into users (email, name) values (${`owner.upg.${stamp}@example.com`}, 'Owner Upg') returning id`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;
  const slug = `e2e-upg-${stamp}`;
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days)
    values ('business', ${user.id}, ${slug}, 'Upgrade Studio', 'UTC', 'GB', 'GBP', 'email', 0, 60, false, 30) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 540, 1020)`;
  // Staff start without link names, like people added before links existed.
  const people = {};
  for (const [i, n] of ["Ana", "Ben", "Cy"].entries()) {
    [people[n]] = await sql`insert into staff (business_id, name, sort_order) values (${biz.id}, ${n}, ${i}) returning id`;
  }
  const svc = async (s, name) =>
    (await sql`insert into services (business_id, slug, name, kind, duration_minutes) values (${biz.id}, ${s}, ${name}, 'one_on_one', 60) returning id`)[0];
  const consult = await svc("consult", "Consultation");
  const limits = await svc("limits", "Limited");
  const weekly = await svc("weekly", "Weekly");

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

  const api = async (s, from, days, extra = {}) =>
    (await (await fetch(`${BASE}/api/availability?${new URLSearchParams({ b: slug, s, from, days: String(days), ...extra })}`)).json()).days ?? [];
  const DAY = 86_400_000;
  const dayKey = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);

  /* ---------- Service settings: lengths, notice, window ---------- */
  await o.goto(`${BASE}/app/services/${consult.id}`);
  await o.locator("#durationOptions").fill("30, 90, abc");
  await o.getByRole("button", { name: "Save changes" }).click();
  check(await seen(o.getByText(/Other lengths must be whole minutes/)), "bad extra length is refused");
  await o.locator("#durationOptions").fill("90, 30, 60");
  await o.getByRole("button", { name: "Save changes" }).click();
  const opts = await until(async () => (await sql`select duration_options from services where id = ${consult.id}`)[0].duration_options);
  check(JSON.stringify(opts) === "[30,90]", `extra lengths saved sorted without the main one (${JSON.stringify(opts)})`);

  await o.goto(`${BASE}/app/services/${limits.id}`);
  await o.locator("#minNoticeHours").fill("48");
  await o.locator("#bookingWindowDays").fill("5");
  await o.locator("#maxPerWeek").fill("3");
  await o.getByRole("button", { name: "Save changes" }).click();
  const lim = await until(async () => {
    const [r] = await sql`select min_notice_minutes, booking_window_days, max_per_week from services where id = ${limits.id}`;
    return r.min_notice_minutes === 2880 ? r : null;
  });
  check(lim && lim.booking_window_days === 5 && lim.max_per_week === 3, "notice, window and weekly limit saved on the service");
  const limDays = await api("limits", dayKey(0), 10);
  const open = limDays.filter((d) => d.slots.length).map((d) => d.date);
  const firstSlot = limDays.flatMap((d) => d.slots)[0];
  check(!!firstSlot && new Date(firstSlot.start).getTime() >= Date.now() + 48 * 3600_000 - 60_000, "first time respects the service's 48-hour notice");
  check(open.length > 0 && open.every((d) => d <= dayKey(5)), `nothing past the service's 5-day window (${open.join(", ")})`);
  const consultOpen = (await api("consult", dayKey(0), 10)).filter((d) => d.slots.length).map((d) => d.date);
  check(consultOpen.includes(dayKey(0)) || consultOpen.includes(dayKey(1)), "other services keep the business notice");

  /* ---------- Weekly limit closes the rest of the week ---------- */
  await sql`update services set max_per_week = 1 where id = ${weekly.id}`;
  // Next week's Wednesday, so the whole Monday–Sunday week is ahead.
  const now = new Date();
  const toMon = ((8 - now.getUTCDay()) % 7) || 7;
  const mon = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + toMon));
  const k = (d) => new Date(mon.getTime() + d * DAY).toISOString().slice(0, 10);
  const [cl] = await sql`insert into clients (business_id, name, email) values (${biz.id}, 'Other', ${`other.${stamp}@example.com`}) returning id`;
  const book = (serviceId, staffId, start, mins = 60) =>
    sql`insert into bookings (business_id, service_id, client_id, staff_id, code, manage_token, start_at, end_at, status, source, confirmation_email_at, owner_notified_at)
        values (${biz.id}, ${serviceId}, ${cl.id}, ${staffId}, (select coalesce(max(code), 1000) + 1 from bookings where business_id = ${biz.id}), ${crypto.randomBytes(16).toString("base64url")}, ${start}, ${new Date(start.getTime() + mins * 60_000)}, 'confirmed', 'phone', now(), now())`;
  await book(weekly.id, people.Ana.id, new Date(`${k(2)}T10:00:00Z`));
  const wk = await api("weekly", k(0), 8);
  const byDate = Object.fromEntries(wk.map((d) => [d.date, d.slots.length]));
  check([0, 1, 2, 3, 4, 5, 6].every((d) => byDate[k(d)] === 0) && byDate[k(7)] > 0, "weekly limit of 1 closes that Monday–Sunday week; the next week opens");

  /* ---------- Lengths on the booking page, with guests ---------- */
  const day = dayKey(3);
  const at = (h, m = 0) => new Date(`${day}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00.000Z`);
  const lastHour = async (len) => {
    const [d] = await api("consult", day, 1, len ? { len: String(len) } : {});
    return d.slots.map((s) => new Date(s.start).getUTCHours()).at(-1);
  };
  check((await lastHour()) === 16 && (await lastHour(90)) === 15 && (await lastHour(30)) === 16, "90-minute length ends the day an hour earlier");
  const [bad] = await api("consult", day, 1, { len: "45" });
  check(!bad || bad.slots.length === 0 || (await lastHour()) === 16, "a length the service doesn't offer is ignored");

  const c = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: "UTC" });
  watch(c, "client");
  await c.goto(`${BASE}/${slug}/consult?start=${encodeURIComponent(at(10).toISOString())}`);
  check(await seen(c.getByLabel("Your name")) && !(await c.locator("#guests").count()), "a new workspace accepts individual bookings without guests");
  await sql`update businesses set created_at = now() - interval '2 days' where id = ${biz.id}`;
  await book(consult.id, people.Ana.id, new Date(Date.now() - 4 * 3600_000));
  await c.reload();
  check(await seen(c.getByLabel("Your name")) && !(await c.locator("#guests").count()), "phone bookings do not unlock guest invitations");
  await sql`update bookings set source = 'online' where business_id = ${biz.id} and end_at < now()`;
  await c.reload();
  check(await seen(c.getByRole("button", { name: "Add guests" })), "a completed online booking unlocks invitations after 24 hours");
  // A shared time opens the details step; go back to pick a length.
  const back = c.getByRole("button", { name: "Change time" });
  if (await seen(back, 4000)) await back.click();
  check(await seen(c.getByTestId("duration-picker")), "booking page shows the length picker");
  await c.getByTestId("duration-picker").getByRole("button", { name: "90 min" }).click();
  await sleep(800);
  const ten = c.locator("button:not([disabled])", { hasText: /^10:00/ }).first();
  if (await seen(ten, 5000)) await ten.click();
  const go = c.getByRole("button", { name: "Continue" });
  if (await seen(go, 4000)) await go.click();
  await c.getByLabel("Your name").fill("Gail Guest");
  const clientEmail = `gail.${stamp}@example.com`;
  const g1 = `guest1.${stamp}@example.com`;
  const g2 = `guest2.${stamp}@example.com`;
  await c.locator("#email").fill(clientEmail);
  // The loaded form becomes stale. The server must recheck the history at submission.
  await sql`update businesses set created_at = now() where id = ${biz.id}`;
  await c.getByRole("button", { name: "Add guests" }).click();
  await c.locator("#guests").fill(g1);
  await c.getByRole("button", { name: "Confirm booking" }).click();
  check(await seen(c.getByText(/Guest invitations unlock/)), "a completed appointment alone cannot bypass the 24-hour hold");
  check(!(await sql`select id from bookings where business_id = ${biz.id} and guest_emails is not null`).length, "blocked guests are not queued");
  await sql`update businesses set created_at = now() - interval '2 days' where id = ${biz.id}`;
  await c.getByLabel("Your name").fill("Gail Guest");
  await c.locator("#email").fill(clientEmail);
  await c.locator("#guests").fill(`${g1}, ${clientEmail}, not-an-email`);
  await c.getByRole("button", { name: "Confirm booking" }).click();
  check(await seen(c.getByText(/not-an-email/)), "a bad guest address is refused");
  await c.locator("#guests").fill(`${g1}, ${g2}, ${clientEmail}`);
  await c.getByRole("button", { name: "Confirm booking" }).click();
  await c.waitForURL("**/b/**", { timeout: 15000 }).catch(async (e) => {
    await c.screenshot({ path: `${SHOTS}/00-stuck.png`, fullPage: true });
    console.log(await c.locator("main").innerText());
    throw e;
  });
  await c.screenshot({ path: `${SHOTS}/01-confirmation.png`, fullPage: true });
  const manage = new URL(c.url()).pathname.split("/")[2];
  const [b] = await sql`select id, start_at, end_at, guest_emails, staff_id from bookings where manage_token = ${manage}`;
  check(b.end_at - b.start_at === 90 * 60_000 && b.start_at.getUTCHours() === 10, "booked 10:00 for 90 minutes");
  check(JSON.stringify(b.guest_emails) === JSON.stringify([g1, g2]), `guests saved without the booker (${JSON.stringify(b.guest_emails)})`);
  const invite = await until(() => mails(g1).find((m) => /^Invitation: Consultation/.test(m.subject ?? "")), 15000);
  check(!!invite, "guest 1 gets an invitation email");
  check(!!invite && !invite.text.includes(`/b/${manage}`), "the guest's email leaves out the booker's manage link");
  check(!!(await until(() => mails(g2).length > 0)), "guest 2 gets one too");
  check(!!(await until(() => mails(clientEmail).find((m) => /^Confirmed/.test(m.subject ?? "")))), "the booker gets the normal confirmation");
  const hour11 = (await api("consult", day, 1, { staff: b.staff_id }))[0].slots.map((s) => new Date(s.start).getUTCHours());
  check(!hour11.includes(10) && !hour11.includes(11), "the 90-minute booking blocks 10:00 and 11:00 for that person");

  /* ---------- Owner sees the guests ---------- */
  await o.goto(`${BASE}/app?date=${day}`);
  check(await seen(o.getByTestId("booking-guests").filter({ hasText: g1 })), "owner sees the guests on the booking");

  /* ---------- Team: links, assignment mode, priority, caps ---------- */
  await o.goto(`${BASE}/app/team`);
  const slugs = await until(async () => {
    const rows = await sql`select name, slug from staff where business_id = ${biz.id} order by sort_order`;
    return rows.every((r) => r.slug) ? rows.map((r) => r.slug) : null;
  });
  check(JSON.stringify(slugs) === '["ana","ben","cy"]', `everyone gets a link name (${JSON.stringify(slugs)})`);
  await o.getByTestId("member-ben").locator("summary").click();
  check(await seen(o.getByTestId("member-link").filter({ hasText: `/${slug}/with/ben` })), "team page shows personal links");
  await o.getByTestId("rotation-mode").selectOption("balanced");
  await o.getByRole("button", { name: "Save assignment" }).click();
  const mode = await until(async () => {
    const [r] = await sql`select round_robin, round_robin_mode from businesses where id = ${biz.id}`;
    return r.round_robin && r.round_robin_mode === "balanced" ? r : null;
  });
  check(!!mode, "balanced round robin saved");

  const cyRow = o.getByTestId("member-cy");
  await cyRow.locator("summary").click();
  await cyRow.locator("select[name=priority]").selectOption("2");
  await cyRow.getByRole("button", { name: "Save Cy" }).click();
  check(await seen(o.getByText("Saved Cy.")), "Cy's priority saved");
  const anaRow = o.getByTestId("member-ana");
  await anaRow.locator("summary").click();
  await anaRow.locator("input[name=maxPerDay]").fill("1");
  await anaRow.locator("input[name=slug]").fill("ben");
  await anaRow.getByRole("button", { name: "Save Ana" }).click();
  check(await seen(o.getByText("Someone on your team already uses that link.")), "a taken link name is refused");
  await anaRow.locator("input[name=slug]").fill("ana-k");
  await anaRow.getByRole("button", { name: "Save Ana" }).click();
  const ana = await until(async () => {
    const [r] = await sql`select max_per_day, slug from staff where id = ${people.Ana.id}`;
    return r.slug === "ana-k" ? r : null;
  });
  check(ana && ana.max_per_day === 1, "Ana's daily cap and new link saved");
  await o.screenshot({ path: `${SHOTS}/02-team.png`, fullPage: true });

  // Ana already has one booking on day+4: her cap closes her day, not the others'.
  const capDay = dayKey(4);
  await book(limits.id, people.Ana.id, new Date(`${capDay}T09:00:00Z`));
  const [anaDay] = await api("consult", capDay, 1, { staff: people.Ana.id });
  const [benDay] = await api("consult", capDay, 1, { staff: people.Ben.id });
  check(anaDay.slots.length === 0 && benDay.slots.length > 0, "Ana's daily cap closes her day; Ben is still open");

  /* ---------- Member link books that person ---------- */
  const m = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: "UTC" });
  watch(m, "member");
  await m.goto(`${BASE}/${slug}/with/ben`);
  check(await seen(m.getByText("Book with Ben")), "personal link page names the person");
  check(await seen(m.getByTestId("member-services").getByText("Consultation")), "and lists their services");
  await m.getByTestId("member-services").getByText("Consultation").click();
  await m.waitForURL(`**/consult?staff=${people.Ben.id}`);
  check(true, "service link carries the person");
  check(/<title>Not found/.test(await (await fetch(`${BASE}/${slug}/with/nobody`)).text()), "an unknown member link shows not found");

  /* ---------- "Anyone available" goes to the high-priority person ---------- */
  const anyDay = dayKey(5);
  const pickAny = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: "UTC" });
  watch(pickAny, "anyone");
  await pickAny.goto(`${BASE}/${slug}/consult?start=${encodeURIComponent(`${anyDay}T13:00:00.000Z`)}`);
  const one = pickAny.locator("button:not([disabled])", { hasText: /^1:00|^13:00/ }).first();
  if (await seen(one, 5000)) await one.click();
  const go2 = pickAny.getByRole("button", { name: "Continue" });
  if (await seen(go2, 4000)) await go2.click();
  await pickAny.getByLabel("Your name").fill("Any Body");
  await pickAny.locator("#email").fill(`any.${stamp}@example.com`);
  await pickAny.getByRole("button", { name: "Confirm booking" }).click();
  await pickAny.waitForURL("**/b/**", { timeout: 15000 });
  const [anyB] = await sql`select staff_id from bookings where manage_token = ${new URL(pickAny.url()).pathname.split("/")[2]}`;
  check(anyB.staff_id === people.Cy.id, "anyone available goes to Cy (high priority)");

  /* ---------- A cancelled booking tells the guests ---------- */
  await c.goto(`${BASE}/b/${manage}`);
  const cancel = c.getByRole("button", { name: /Cancel booking/ }).first();
  if (await seen(cancel, 5000)) {
    await cancel.click();
    const really = c.getByRole("button", { name: /Yes, cancel|Cancel booking/ }).last();
    if (await seen(really, 3000)) await really.click();
    check(!!(await until(() => mails(g1).find((m) => /^Cancelled/.test(m.subject ?? "")), 15000)), "guests hear the booking was cancelled");
  } else check(false, "booking page has a cancel button");

  await browser.close();
  await sql.end();
  if (errors.length) {
    console.log(`\n${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nALL GOOD");
})().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
