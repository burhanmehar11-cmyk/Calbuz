/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for self-service rescheduling and the cancellation and
 * change policy: the owner sets the rules, clients move or cancel within
 * them, and are pointed to the business once the cut-off has passed.
 * Runs against a server on a LOCAL database:
 *
 *   npm run build && npm start > /tmp/server.log 2>&1
 *   SERVER_LOG=/tmp/server.log BASE_URL=http://localhost:3000 npm run test:e2e:reschedule
 *
 * Screenshots go to ./e2e-shots/reschedule (or $SHOTS_DIR/reschedule).
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/reschedule";
const SERVER_LOG = process.env.SERVER_LOG;
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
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
const serverLog = () => (SERVER_LOG ? fs.readFileSync(SERVER_LOG, "utf8") : "");
/** The text of the last logged email to this address with this subject start. */
const mailTo = (to, subject) => {
  const log = serverLog();
  const i = log.lastIndexOf(`[email] to=${to} subject="${subject}`);
  return i >= 0 ? log.slice(i, i + 3000) : null;
};

(async () => {
  const stamp = Date.now().toString(36);
  const OWNER = `owner.move.${stamp}@example.com`;
  const [user] = await sql`insert into users (email, name) values (${OWNER}, 'Owner Move') returning id`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;

  /* ---------- A studio on UTC (Abidjan) open around the clock, one person, a 30-minute session ---------- */
  const slug = `e2e-move-${stamp}`;
  const [biz] = await sql`
    insert into businesses (owner_id, slug, name, timezone, country, currency, contact_mode, whatsapp_number, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days)
    values (${user.id}, ${slug}, 'Move Studio', 'Africa/Abidjan', 'GB', 'GBP', 'both', '+447400900900', 0, 30, false, 30) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 0, 1440)`;
  const [svc] = await sql`
    insert into services (business_id, slug, name, kind, duration_minutes, price_minor, deposit_minor)
    values (${biz.id}, 'session', 'Session', 'one_on_one', 30, 0, 0) returning id`;

  let code = 5000;
  /** A confirmed booking made straight in the database, `hours` from now on the half hour. */
  async function booking(name, mail, hours) {
    const start = new Date(Math.ceil((Date.now() + hours * 3_600_000) / 1_800_000) * 1_800_000);
    const [cl] = await sql`insert into clients (business_id, name, email, phone) values (${biz.id}, ${name}, ${mail}, ${`+4474001${String(code).slice(-5)}`}) returning id`;
    const manage = crypto.randomBytes(16).toString("base64url");
    const [b] = await sql`
      insert into bookings (business_id, service_id, client_id, code, manage_token, start_at, end_at, status, source, confirmation_email_at, owner_notified_at)
      values (${biz.id}, ${svc.id}, ${cl.id}, ${code++}, ${manage}, ${start}, ${new Date(start.getTime() + 30 * 60_000)}, 'confirmed', 'online', now(), now())
      returning id`;
    return { id: b.id, manage, start, row: async () => (await sql`select * from bookings where id = ${b.id}`)[0] };
  }

  const browser = await chromium.launch();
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

  /* ---------- Owner sets the policy ---------- */
  await o.goto(`${BASE}/app/settings`);
  const pol = o.getByTestId("policy-settings");
  await pol.waitFor();
  check((await o.locator("#rescheduleNoticeMinutes").inputValue()) === "0" && (await o.locator("#maxReschedules").inputValue()) === "", "default policy: changes any time, no limit");
  await o.locator("#rescheduleNoticeMinutes").selectOption("120");
  await o.locator("#maxReschedules").selectOption("1");
  await o.locator("#cancelNoticeMinutes").selectOption("1440");
  await o.locator("#policyText").fill("Deposits are refunded for cancellations made 24 hours ahead.");
  await o.getByRole("button", { name: "Save settings" }).click();
  const saved = await until(async () => {
    const [b] = await sql`select * from businesses where id = ${biz.id}`;
    return b.reschedule_notice_minutes === 120 && b.max_reschedules === 1 && b.cancel_notice_minutes === 1440 && /refunded/.test(b.policy_text || "") ? b : null;
  });
  check(!!saved, "policy saved: changes up to 2 hours before, once; cancel up to 24 hours before; own words");
  check(saved?.client_can_cancel === true && saved?.client_can_reschedule === true, "both client switches stay on");
  await o.screenshot({ path: `${SHOTS}/01-settings.png`, fullPage: true });

  /* ---------- New clients see the policy before they book ---------- */
  const phone = await browser.newContext({ ...devices["iPhone 13"], timezoneId: "UTC" });
  const c = await phone.newPage();
  watch(c, "client");
  await c.goto(`${BASE}/${slug}/session`);
  await c.locator("button:not([disabled])", { hasText: /^\d{1,2}:\d{2}/ }).first().click();
  await c.getByRole("button", { name: "Continue" }).click();
  const note = c.getByTestId("policy-note");
  check(await seen(note), "booking form shows the cancellation and change policy");
  const noteText = (await note.innerText().catch(() => "")) || "";
  check(/Cancel online up to 24 hours before/.test(noteText) && /2 hours before your appointment \(once per booking\)/.test(noteText) && /refunded/.test(noteText), "policy lists the cut-offs, the limit and the business's words");

  /* ---------- A booking three days out: the client moves it ---------- */
  const A_MAIL = `ayesha.${stamp}@example.com`;
  const a = await booking("Ayesha Move", A_MAIL, 72);
  const day = a.start.toISOString().slice(0, 10);
  const avail = async (tok, from) =>
    fetch(`${BASE}/api/availability?${new URLSearchParams({ reschedule: tok, from, days: "1" })}`).then(async (r) => ({ status: r.status, body: await r.json() }));
  const own = await avail(a.manage, day);
  check(own.status === 200 && own.body.days[0].slots.some((s) => new Date(s.start).getTime() === a.start.getTime()), "the booking's own time doesn't block it from staying nearby");
  const pub = await (await fetch(`${BASE}/api/availability?${new URLSearchParams({ b: slug, s: "session", from: day, days: "1" })}`)).json();
  check(!pub.days[0].slots.some((s) => new Date(s.start).getTime() === a.start.getTime()), "for everyone else that time is taken");

  await c.goto(`${BASE}/b/${a.manage}`);
  check(await seen(c.getByTestId("reschedule")), "booking page offers Change time");
  check(await seen(c.getByTestId("cancel-booking")), "and Cancel booking");
  await c.getByTestId("policy").locator("summary").click();
  check(/refunded/.test(await c.getByTestId("policy").innerText()), "booking page shows the policy");
  await c.screenshot({ path: `${SHOTS}/02-manage.png`, fullPage: true });
  await sql`insert into booking_email_sends (booking_id, kind) select id, 'reminder:1440' from bookings where manage_token = ${a.manage}`;
  await c.getByTestId("reschedule").click();
  await c.waitForURL("**/reschedule");
  check(/now /.test(await c.getByTestId("current-time").innerText()), "reschedule page says the current time");
  await c.screenshot({ path: `${SHOTS}/03-pick.png`, fullPage: true });
  const first = c.locator("button:not([disabled])", { hasText: /^\d{1,2}:\d{2}/ }).first();
  await first.click();
  await c.getByRole("button", { name: "Continue" }).click();
  await c.getByTestId("move-summary").waitFor();
  check(await seen(c.getByTestId("policy-note")), "the policy shows before confirming the move");
  await c.getByLabel(/Reason for the change/).fill("Work meeting moved");
  await c.screenshot({ path: `${SHOTS}/04-confirm.png`, fullPage: true });
  await c.getByRole("button", { name: "Confirm new time" }).click();
  await c.waitForURL("**/b/*?moved=1", { timeout: 15000 }).catch(() => {});
  check(await seen(c.getByTestId("moved-flash")), "client sees that the booking moved");
  const movedRow = await until(async () => {
    const r = await a.row();
    return r.reschedule_count === 1 ? r : null;
  });
  check(!!movedRow && movedRow.start_at.getTime() !== a.start.getTime() && movedRow.previous_start_at?.getTime() === a.start.getTime(), "booking has its new time and remembers the old one");
  check(movedRow?.reschedule_reason === "Work meeting moved" && movedRow?.status === "confirmed", "reason stored, still confirmed");
  const sends = await sql`select kind from booking_email_sends where booking_id = ${movedRow.id}`;
  check(sends.length === 0, "reminders sent for the old time are cleared, so the new time gets its own");
  await c.screenshot({ path: `${SHOTS}/05-moved.png`, fullPage: true });
  if (SERVER_LOG) {
    const toClient = await until(() => mailTo(A_MAIL, "Rescheduled: Session"));
    check(!!toClient && /has moved/.test(toClient) && /Was:/.test(toClient) && /Cancel online up to 24 hours/.test(toClient), "client gets a Rescheduled email with the old time and the policy");
    const toOwner = await until(() => mailTo(OWNER, "Rescheduled: Session"));
    check(!!toOwner && /Ayesha Move moved their booking/.test(toOwner) && /Reason: Work meeting moved/.test(toOwner), "owner gets a Rescheduled email with the reason");
  }
  const ev = await sql`select key from activity_events where target_id = ${a.id} and key = 'booking.rescheduled'`;
  check(ev.length === 1, "activity log has the move");

  /* ---------- Moved once (the limit), and now soon: both buttons give way to the business's details ---------- */
  await c.goto(`${BASE}/b/${a.manage}`);
  check(!(await c.getByTestId("reschedule").count()), "no Change time after the one allowed move");
  const blocked = (await c.getByTestId("change-blocked").innerText().catch(() => "")) || "";
  check(/moved as many times as Move Studio allows/.test(blocked), "the page explains the limit");
  check((await avail(a.manage, day)).status === 403, "the availability API refuses to offer times past the limit");
  await c.goto(`${BASE}/b/${a.manage}/reschedule`);
  check(await seen(c.getByTestId("reschedule-blocked")), "the reschedule page refuses too");

  /* ---------- Owner sees the move on the booking ---------- */
  await o.goto(`${BASE}/app/bookings`);
  const row = o.locator("li", { hasText: "Ayesha Move" });
  await row.locator("summary").first().click().catch(() => {});
  check(await seen(o.getByTestId("moved-badge")), "owner's card says Moved by client and the old time");
  check(await seen(o.getByText("Why moved: Work meeting moved")), "owner's card shows the reason");
  await o.screenshot({ path: `${SHOTS}/06-owner.png`, fullPage: true });

  /* ---------- Cancel with a reason, three days out ---------- */
  const B_MAIL = `bilal.${stamp}@example.com`;
  const b = await booking("Bilal Cancel", B_MAIL, 75);
  await c.goto(`${BASE}/b/${b.manage}`);
  await c.getByTestId("cancel-booking").click();
  check(/refunded/.test(await c.getByTestId("cancel-confirm").innerText()), "the cancel box repeats the business's policy");
  await c.getByTestId("cancel-confirm").locator("textarea").fill("Feeling unwell");
  await c.getByRole("button", { name: "Yes, cancel" }).click();
  const cancelled = await until(async () => {
    const r = await b.row();
    return r.status === "cancelled" ? r : null;
  });
  check(cancelled?.cancel_reason === "Feeling unwell", "cancelled with the reason stored");
  check(await seen(c.getByText("This booking is cancelled")), "client sees it's cancelled");
  if (SERVER_LOG) {
    const toOwner = await until(() => mailTo(OWNER, "Cancelled: Session"));
    check(!!toOwner && /Bilal Cancel cancelled/.test(toOwner) && /Reason: Feeling unwell/.test(toOwner), "owner gets a Cancelled email with the reason");
    check(!!(await until(() => mailTo(B_MAIL, "Cancelled: Session"))), "client gets a cancellation email");
  }

  /* ---------- Three hours out: may still move (2-hour cut-off) but not cancel (24-hour cut-off) ---------- */
  const C_MAIL = `chen.${stamp}@example.com`;
  const cc = await booking("Chen Soon", C_MAIL, 3);
  await c.goto(`${BASE}/b/${cc.manage}`);
  check(await seen(c.getByTestId("reschedule")), "3 hours ahead: Change time still offered");
  check(!(await c.getByTestId("cancel-booking").count()), "3 hours ahead: no Cancel button inside the 24-hour cut-off");
  check(/Online changes close 24 hours before your appointment\. To cancel now, please contact Move Studio\./.test(await c.getByTestId("change-blocked").innerText()), "the page says why and who to contact");
  await c.screenshot({ path: `${SHOTS}/07-cutoff.png`, fullPage: true });

  /* ---------- Owner turns client changes off ---------- */
  await o.goto(`${BASE}/app/settings`);
  await o.getByTestId("policy-settings").waitFor();
  await o.getByLabel("Clients can change their time").uncheck();
  await o.getByRole("button", { name: "Save settings" }).click();
  check(await until(async () => (await sql`select client_can_reschedule from businesses where id = ${biz.id}`)[0].client_can_reschedule === false), "owner turned off client changes");
  await c.goto(`${BASE}/b/${cc.manage}`);
  check(!(await c.getByTestId("reschedule").count()), "no Change time when the owner turned it off");
  check(/To change or cancel, please contact Move Studio|To change the time, please contact Move Studio/.test(await c.getByTestId("change-blocked").innerText()), "the page points to the business");

  await browser.close();
  await sql.end();
  if (errors.length) {
    console.log("\nFAILURES:\n- " + errors.join("\n- "));
    process.exit(1);
  }
  console.log("\nALL GOOD");
})().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
