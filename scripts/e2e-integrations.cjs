/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for the calendar and video integrations (Google Calendar,
 * Outlook, Zoom) with the providers mocked, against a running server on a
 * LOCAL database:
 *
 *   npm run build
 *   INTEGRATIONS_MOCK=1 INTEGRATIONS_KEY=$(openssl rand -base64 32) \
 *   INTEGRATIONS_MOCK_FILE=/tmp/integrations.jsonl npm start > /tmp/server.log 2>&1
 *   INTEGRATIONS_MOCK_FILE=/tmp/integrations.jsonl SERVER_LOG=/tmp/server.log \
 *   BASE_URL=http://localhost:3000 npm run test:e2e:integrations
 *
 * With INTEGRATIONS_MOCK=1 the "consent screen" says yes at once, busy times
 * are read from INTEGRATIONS_MOCK_FILE, and every event or meeting the server
 * creates or deletes is appended to the same file, which this script reads.
 * SERVER_LOG (optional, server without SMTP_URL) lets it check the emailed
 * confirmation carries the meeting link.
 * Screenshots go to ./e2e-shots/integrations (or $SHOTS_DIR/integrations).
 */
require("dotenv/config");
const { chromium } = require("playwright");
const pickDay = require("./pick-day.cjs");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/integrations";
const MOCK = process.env.INTEGRATIONS_MOCK_FILE;
const SERVER_LOG = process.env.SERVER_LOG;
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!MOCK) {
  console.error("Set INTEGRATIONS_MOCK_FILE (the same file as the server's).");
  process.exit(1);
}
fs.writeFileSync(MOCK, "");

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
const mockLog = () =>
  fs
    .readFileSync(MOCK, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
const addBusy = (provider, start, end) =>
  fs.appendFileSync(MOCK, JSON.stringify({ type: "busy", provider, start: start.toISOString(), end: end.toISOString() }) + "\n");
const serverLog = () => (SERVER_LOG ? fs.readFileSync(SERVER_LOG, "utf8") : "");

(async () => {
  const stamp = Date.now().toString(36);

  /* ---------- A business of our own: UTC, open 08:00–18:00, two people ---------- */
  const email = `cal.${stamp}@example.com`;
  const [user] = await sql`insert into users (email, name) values (${email}, 'Owner Cal') returning id`;
  const slug = `e2e-cal-${stamp}`;
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days)
    values ('business', ${user.id}, ${slug}, 'Calendar Studio', 'UTC', 'GB', 'GBP', 0, 30, false, 30) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 0, 1440)`;
  const [ana] = await sql`insert into staff (business_id, name) values (${biz.id}, 'Ana') returning id`;
  const [ben] = await sql`insert into staff (business_id, name) values (${biz.id}, 'Ben') returning id`;
  const svc = async (slugS, name, kind, staffIds) => {
    const [s] = await sql`
      insert into services (business_id, slug, name, kind, duration_minutes, price_minor, deposit_minor, location_kind)
      values (${biz.id}, ${slugS}, ${name}, 'one_on_one', 30, 0, 0, ${kind}) returning id`;
    for (const id of staffIds) await sql`insert into service_staff (service_id, staff_id) values (${s.id}, ${id})`;
    return s;
  };
  const visit = await svc("visit", "Studio visit", "in_person", [ana.id, ben.id]);
  const zoomCall = await svc("zoom-call", "Zoom call", "in_person", [ana.id, ben.id]);
  await svc("meet-call", "Meet call", "google_meet", [ana.id]);
  await svc("teams-call", "Teams call", "teams", [ana.id, ben.id]);
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;

  const browser = await chromium.launch();
  const watch = (pg, who) => {
    pg.on("pageerror", (e) => errors.push(`${who} pageerror: ${e.message}`));
    pg.on("console", (m) => {
      if (m.type() === "error" && !/404|Failed to load resource/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
  };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, timezoneId: "UTC" });
  await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const o = await ctx.newPage();
  watch(o, "owner");

  /* ---------- Guards on the OAuth routes ---------- */
  const anon = await fetch(`${BASE}/api/integrations/google/start`, { redirect: "manual" });
  check([302, 303, 307].includes(anon.status) && /\/login/.test(anon.headers.get("location") || ""), "Connect without a session goes to log in");
  const forged = await fetch(`${BASE}/api/integrations/google/callback?code=x&state=forged`, {
    redirect: "manual",
    headers: { Cookie: `calbuz_session=${token}` },
  });
  check(/error=expired/.test(forged.headers.get("location") || ""), "a callback without the matching state cookie is refused");
  check((await fetch(`${BASE}/api/integrations/nope/start`, { redirect: "manual", headers: { Cookie: `calbuz_session=${token}` } })).status === 404, "unknown provider is 404");

  /* ---------- The Zoom location option in the service form ---------- */
  await o.goto(`${BASE}/app/services/${zoomCall.id}`);
  await o.locator("#locationKind").selectOption("zoom");
  await o.getByRole("button", { name: /Save/ }).first().click();
  check(
    await until(async () => (await sql`select location_kind from services where id = ${zoomCall.id}`)[0].location_kind === "zoom"),
    "service set to Zoom from the service form",
  );

  /* ---------- Connect Google Calendar, Outlook and Zoom from Integrations ---------- */
  await o.goto(`${BASE}/app/integrations`);
  await o.screenshot({ path: `${SHOTS}/01-before.png`, fullPage: true });
  for (const [name, slugP] of [
    ["Google Calendar", "google"],
    ["Outlook Calendar", "outlook"],
    ["Zoom", "zoom"],
  ]) {
    await o.getByRole("link", { name: `Connect ${name}` }).click();
    await o.waitForURL(`**/app/integrations?connected=${slugP}`, { timeout: 15000 });
    check(await seen(o.getByText(`${name} is connected.`)), `${name} connected (flash shown)`);
  }
  const conns = await sql`select * from integration_connections where business_id = ${biz.id} order by provider`;
  check(conns.map((c) => c.provider).join(",") === "google_calendar,outlook_calendar,zoom", "three connections stored");
  check(
    conns.every((c) => /^v1\./.test(c.access_token_enc) && !/mock-access/.test(c.access_token_enc) && !/mock-refresh/.test(c.refresh_token_enc || "")),
    "tokens are sealed in the database (no plain token)",
  );
  check(conns.every((c) => c.account_label && c.status === "active"), "each connection has its account label and is active");
  check(!(await o.getByRole("link", { name: /Connect another Zoom/ }).count()), "Zoom offers no second connection");
  check(await seen(o.getByRole("link", { name: "Connect another Google Calendar" })), "Google offers another calendar");
  await o.screenshot({ path: `${SHOTS}/02-connected.png`, fullPage: true });

  // Google is Ana's own calendar: pick her in the row and save.
  const googleRow = o.getByTestId("connection").filter({ hasText: "owner@google.test" });
  await googleRow.getByLabel("Whose calendar").selectOption(ana.id);
  await googleRow.getByRole("button", { name: "Save" }).click();
  check(
    await until(async () => (await sql`select staff_id from integration_connections where provider = 'google_calendar' and business_id = ${biz.id}`)[0].staff_id === ana.id),
    "Google calendar assigned to Ana",
  );

  /* ---------- Busy times block slots ---------- */
  const day = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10); // two days out, UTC
  const at = (hm) => new Date(`${day}T${hm}:00Z`);
  addBusy("outlook_calendar", at("10:00"), at("12:00")); // business-wide
  addBusy("google_calendar", at("14:00"), at("16:00")); // Ana only
  const slots = async (staffId, days = 1) => {
    const q = new URLSearchParams({ b: slug, s: "visit", from: day, days: String(days) });
    if (staffId) q.set("staff", staffId);
    const j = await (await fetch(`${BASE}/api/availability?${q}`)).json();
    return (j.days?.[0]?.slots ?? []).map((s) => new Date(s.start).toISOString().slice(11, 16));
  };
  const anaSlots = await slots(ana.id);
  const benSlots = await slots(ben.id);
  const anySlots = await slots(null);
  console.log("  Ana:", anaSlots.join(" "));
  console.log("  Ben:", benSlots.join(" "));
  check(anaSlots.includes("09:30") && anaSlots.includes("12:00") && anaSlots.includes("16:00"), "Ana is open around the busy times");
  check(!anaSlots.some((t) => t >= "10:00" && t < "12:00"), "Outlook busy 10:00–12:00 blocks Ana");
  check(!benSlots.some((t) => t >= "10:00" && t < "12:00"), "Outlook busy 10:00–12:00 blocks Ben (business-wide calendar)");
  check(!anaSlots.some((t) => t >= "14:00" && t < "16:00"), "Ana's Google busy 14:00–16:00 blocks her");
  check(benSlots.includes("14:00") && benSlots.includes("15:30"), "Ana's Google busy leaves Ben open 14:00–16:00");
  check(anySlots.includes("14:00") && !anySlots.includes("10:00"), "'Anyone' shows 14:00 (Ben) but not 10:00");

  // Turn off conflict checks on Outlook: 10:00 comes back.
  const outlookRow = o.getByTestId("connection").filter({ hasText: "owner@outlook.test" });
  await outlookRow.getByRole("checkbox", { name: "Busy times block booking slots" }).uncheck();
  await outlookRow.getByRole("button", { name: "Save" }).click();
  check(
    await until(async () => (await sql`select settings from integration_connections where provider = 'outlook_calendar' and business_id = ${biz.id}`)[0].settings.checkConflicts === false),
    "Outlook conflict check turned off",
  );
  check((await slots(ben.id)).includes("10:00"), "with the check off, 10:00 is bookable again");
  await outlookRow.getByRole("checkbox", { name: "Busy times block booking slots" }).check();
  await outlookRow.getByRole("button", { name: "Save" }).click();
  await until(async () => (await sql`select settings from integration_connections where provider = 'outlook_calendar' and business_id = ${biz.id}`)[0].settings.checkConflicts === true);

  /* ---------- A client books the Zoom service ---------- */
  const client = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, timezoneId: "UTC" });
  const c = await client.newPage();
  watch(c, "client");
  async function book(serviceSlug, name, mail, phone) {
    await c.goto(`${BASE}/${slug}/${serviceSlug}`);
    const slotBtn = c.locator("button", { hasText: /^\d{1,2}:\d{2}/ }).first();
    await slotBtn.waitFor();
    await slotBtn.click();
    await c.getByRole("button", { name: "Continue" }).click();
    await c.getByLabel("Your name").fill(name);
    await c.locator("#phone").fill(phone);
    await c.locator("#email").fill(mail);
    await c.getByRole("button", { name: "Confirm booking" }).click();
    await c.waitForURL("**/b/**", { timeout: 15000 }).catch(async (e) => {
      await c.screenshot({ path: `${SHOTS}/fail-${serviceSlug}.png`, fullPage: true });
      throw e;
    });
    const manage = new URL(c.url()).pathname.split("/")[2];
    return { manage, row: async () => (await sql`select * from bookings where manage_token = ${manage}`)[0] };
  }
  const ZMAIL = `zoomer.${stamp}@example.com`;
  const z = await book("zoom-call", "Zoe Zoom", ZMAIL, "+447400123456");
  let zRow = await until(async () => {
    const r = await z.row();
    return r.integrations_synced_at ? r : null;
  });
  check(!!zRow, "Zoom booking synced");
  check(zRow?.meeting_provider === "zoom" && /^https:\/\/zoom\.us\/j\//.test(zRow?.meeting_url || "") && zRow?.meeting_external_id !== "pending", "Zoom meeting created and stored on the booking");
  const zMeeting = mockLog().find((l) => l.type === "meeting_created" && l.joinUrl === zRow?.meeting_url);
  check(!!zMeeting && /Zoom call: Zoe Zoom with (Ana|Ben)/.test(zMeeting.topic), "Zoom API called with the topic and time");
  let zEvents = await sql`select e.external_id, ic.provider from booking_calendar_events e join integration_connections ic on ic.id = e.connection_id where e.booking_id = ${zRow.id} order by ic.provider`;
  const expected = zRow.staff_id === ana.id ? "google_calendar,outlook_calendar" : "outlook_calendar";
  check(zEvents.map((e) => e.provider).join(",") === expected, `calendar events in ${expected} (booking is with ${zRow.staff_id === ana.id ? "Ana" : "Ben"})`);
  const zCreated = mockLog().filter((l) => l.type === "event_created" && zEvents.some((e) => e.external_id === l.id));
  check(zCreated.length === zEvents.length && zCreated.every((e) => e.title === "Zoom call: Zoe Zoom"), "each calendar event has the service and client as its title");
  await c.reload();
  check(await seen(c.getByTestId("join-meeting")), "booking page shows Join on Zoom");
  check(((await c.getByTestId("join-meeting").getAttribute("href")) || "") === zRow.meeting_url, "the join button links to the meeting");
  await c.screenshot({ path: `${SHOTS}/03-zoom-booking.png`, fullPage: true });
  if (SERVER_LOG) {
    const ok = await until(() => {
      const log = serverLog();
      const i = log.indexOf(`[email] to=${ZMAIL}`);
      return i >= 0 && log.slice(i, i + 4000).includes(zRow.meeting_url);
    });
    check(ok, "confirmation email carries the Zoom link");
  }

  /* ---------- Google Meet service: Meet link from Ana's Google calendar ---------- */
  const m = await book("meet-call", "Mo Meet", `meet.${stamp}@example.com`, "+447400123458");
  const mRow = await until(async () => {
    const r = await m.row();
    return r.integrations_synced_at ? r : null;
  });
  check(mRow?.meeting_provider === "google_meet" && /^https:\/\/meet\.google\.com\//.test(mRow?.meeting_url || ""), "Google Meet link created through Google Calendar");
  const meetEv = mockLog().find((l) => l.type === "event_created" && l.meetUrl === mRow?.meeting_url);
  check(meetEv?.provider === "google_calendar", "the Meet link came from the Google event");
  await c.reload();
  check(/Google Meet/.test((await c.getByTestId("join-meeting").innerText().catch(() => "")) || ""), "booking page shows Join on Google Meet");

  /* ---------- Microsoft Teams service: Teams link from the Outlook calendar ---------- */
  const TMAIL = `teams.${stamp}@example.com`;
  const t = await book("teams-call", "Tia Teams", TMAIL, "+447400123459");
  const tRow = await until(async () => {
    const r = await t.row();
    return r.integrations_synced_at ? r : null;
  });
  check(tRow?.meeting_provider === "teams" && /^https:\/\/teams\.microsoft\.com\//.test(tRow?.meeting_url || ""), "Teams link created through Outlook Calendar");
  const teamsEv = mockLog().find((l) => l.type === "event_created" && l.meetUrl === tRow?.meeting_url);
  check(teamsEv?.provider === "outlook_calendar", "the Teams link came from the Outlook event");
  await c.reload();
  check(/Microsoft Teams/.test((await c.getByTestId("join-meeting").innerText().catch(() => "")) || ""), "booking page shows Join on Microsoft Teams");
  if (SERVER_LOG) {
    const ok = await until(() => {
      const log = serverLog();
      const i = log.indexOf(`[email] to=${TMAIL}`);
      return i >= 0 && log.slice(i, i + 4000).includes(tRow.meeting_url) && log.slice(i, i + 4000).includes("Join on Microsoft Teams");
    });
    check(ok, "confirmation email carries the Teams link");
  }

  /* ---------- Owner sees the meeting on the booking card ---------- */
  await o.goto(`${BASE}/app/bookings`);
  await o.locator("li", { hasText: "Zoe Zoom" }).locator("summary").first().click();
  check(await seen(o.locator(`a[href="${zRow.meeting_url}"]`)), "owner's booking details link the Zoom meeting");

  /* ---------- Moving the booking: old meeting and events go, new ones are made ---------- */
  await c.goto(`${BASE}/b/${z.manage}`);
  await c.getByTestId("reschedule").click();
  await c.waitForURL("**/reschedule");
  // Tomorrow: late in the evening today has too few times left.
  await pickDay(c, 1);
  await c.locator("button:not([disabled])", { hasText: /^\d{1,2}:\d{2}/ }).nth(1).click();
  await c.getByRole("button", { name: "Continue" }).click();
  await c.getByRole("button", { name: "Confirm new time" }).click();
  await c.waitForURL("**?moved=1", { timeout: 15000 }).catch(() => {});
  const moved = await until(async () => {
    const r = await z.row();
    return r.reschedule_count === 1 && r.integrations_synced_at && r.meeting_url && r.meeting_url !== zRow.meeting_url ? r : null;
  }, 20000);
  check(!!moved, "moved booking synced again with a new Zoom link");
  const movedLog = mockLog();
  check(movedLog.some((l) => l.type === "meeting_deleted" && l.id === zRow.meeting_external_id), "the old Zoom meeting was deleted");
  check(zEvents.every((e) => movedLog.some((l) => l.type === "event_deleted" && l.id === e.external_id)), "the old calendar events were deleted");
  const newMeeting = movedLog.find((l) => l.type === "meeting_created" && l.joinUrl === moved?.meeting_url);
  check(!!newMeeting && new Date(newMeeting.start).getTime() === moved.start_at.getTime(), "the new Zoom meeting is at the new time");
  if (moved) {
    zRow = moved;
    zEvents = await sql`select e.external_id, ic.provider from booking_calendar_events e join integration_connections ic on ic.id = e.connection_id where e.booking_id = ${zRow.id} order by ic.provider`;
    check(zEvents.length > 0 && zEvents.every((e) => e.external_id !== "pending"), "new calendar events made for the new time");
  }
  if (SERVER_LOG) {
    const ok = await until(() => {
      const log = serverLog();
      const i = log.lastIndexOf(`[email] to=${ZMAIL} subject="Rescheduled:`);
      return i >= 0 && log.slice(i, i + 4000).includes(zRow.meeting_url);
    });
    check(ok, "the Rescheduled email carries the new Zoom link");
  }

  /* ---------- Cancelling removes the events and the meeting ---------- */
  await c.goto(`${BASE}/b/${z.manage}`);
  await c.getByRole("button", { name: "Cancel booking" }).click();
  await c.getByRole("button", { name: "Yes, cancel" }).click();
  check(
    await until(async () => (await sql`select count(*)::int n from booking_calendar_events where booking_id = ${zRow.id}`)[0].n === 0),
    "cancelled booking has no calendar events left",
  );
  const log = mockLog();
  check(log.some((l) => l.type === "meeting_deleted" && l.id === zRow.meeting_external_id), "Zoom meeting deleted");
  check(zEvents.every((e) => log.some((l) => l.type === "event_deleted" && l.id === e.external_id)), "each calendar event deleted");

  /* ---------- Front desk can book into a busy calendar time ---------- */
  await o.goto(`${BASE}/app/bookings/new`);
  await o.getByLabel("Client name").fill("Desk Walk");
  await o.getByLabel("Mobile number").fill("07400 123457");
  await o.getByLabel("Service").selectOption(visit.id);
  const dateField = o.getByLabel("Date");
  if (await dateField.count()) await dateField.fill(day);
  await o.getByLabel("Time").fill("10:30");
  await o.getByRole("button", { name: "Book it" }).click();
  check(
    await until(async () => (await sql`select count(*)::int n from bookings b join clients cl on cl.id = b.client_id where b.business_id = ${biz.id} and cl.name = 'Desk Walk'`)[0].n === 1),
    "front desk booked 10:30 although the calendar is busy",
  );

  /* ---------- Disconnect ---------- */
  await o.goto(`${BASE}/app/integrations`);
  const zoomRow = o.getByTestId("connection").filter({ hasText: "owner@zoom.test" });
  await zoomRow.getByRole("button", { name: "Disconnect" }).click();
  await zoomRow.getByRole("button", { name: "Disconnect" }).click();
  check(
    await until(async () => (await sql`select count(*)::int n from integration_connections where business_id = ${biz.id} and provider = 'zoom'`)[0].n === 0),
    "Zoom disconnected",
  );
  check(await seen(o.getByRole("link", { name: "Connect Zoom" })), "Connect Zoom shows again");
  const events = await sql`select key from activity_events where business_id = ${biz.id} and key like 'integration.%'`;
  const types = new Set(events.map((e) => e.key));
  check(["integration.connected", "integration.booking_synced", "integration.disconnected"].every((t) => types.has(t)), "activity log has connected, synced and disconnected");

  // Dark mode screenshot of the page.
  await o.emulateMedia({ colorScheme: "dark" });
  await o.reload();
  await o.getByTestId("connection").first().waitFor();
  await o.screenshot({ path: `${SHOTS}/04-dark.png`, fullPage: true });

  await browser.close();
  await sql.end();
  console.log(errors.length ? `\n${errors.length} FAILED:\n- ${errors.join("\n- ")}` : "\nALL GOOD");
  process.exit(errors.length ? 1 : 0);
})().catch(async (e) => {
  console.error(e);
  await sql.end().catch(() => {});
  process.exit(1);
});
