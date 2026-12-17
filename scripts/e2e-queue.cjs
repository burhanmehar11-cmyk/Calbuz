/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end acceptance test for the clinic queue and its WhatsApp automation,
 * against a running server on a LOCAL database:
 *
 *   npm run build
 *   WHATSAPP_MOCK=1 WHATSAPP_MOCK_OUTBOX=/tmp/wa-outbox.jsonl WHATSAPP_APP_SECRET=e2e-secret \
 *   CALBUZ_TEST_CLOCK=1 CRON_SECRET=e2e-cron ADMIN_EMAILS=demo@calbuz.com npm start
 *   WHATSAPP_MOCK_OUTBOX=/tmp/wa-outbox.jsonl WHATSAPP_APP_SECRET=e2e-secret CRON_SECRET=e2e-cron \
 *   BASE_URL=http://localhost:3000 npm run test:e2e:queue
 *
 * It makes its own clinic (one doctor, a 10-minute visit, local time about
 * 10:00 by choosing a time zone), then follows the acceptance plan: the desk
 * calls #12 while patient #14 watches on a phone, +10 min, one turn alert,
 * a follow-up after the test clock moves 7 days, then a 14-day service,
 * opt-out on the booking page, a STOP reply, a cancellation, a no-show and
 * a patient who already booked again. The mock sender writes each message
 * to WHATSAPP_MOCK_OUTBOX, which this script reads.
 * With SERVER_LOG=<the server's log file> (and no SMTP_URL on the server) it
 * also checks the confirmation emails, which the server prints to its log.
 * Screenshots go to ./e2e-shots/queue (or $SHOTS_DIR/queue).
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/queue";
const OUTBOX = process.env.WHATSAPP_MOCK_OUTBOX;
// Optional: the server's log. Without SMTP_URL the server prints each email there,
// so the confirmation-email checks read it.
const SERVER_LOG = process.env.SERVER_LOG;
const APP_SECRET = process.env.WHATSAPP_APP_SECRET;
const CRON = process.env.CRON_SECRET;
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!OUTBOX || !APP_SECRET || !CRON) {
  console.error("Set WHATSAPP_MOCK_OUTBOX, WHATSAPP_APP_SECRET and CRON_SECRET (the same values as the server).");
  process.exit(1);
}
fs.writeFileSync(OUTBOX, "");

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
const outbox = () =>
  fs
    .readFileSync(OUTBOX, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
const sentTo = (phone, kind) => outbox().filter((m) => m.to === phone && (!kind || m.kind === kind));
const jobs = (bookingId) => sql`select kind, status, reason, due_at from message_jobs where booking_id = ${bookingId} order by kind`;
const job = async (bookingId, kind) => (await jobs(bookingId)).find((j) => j.kind === kind);
/** Emails the server printed (no SMTP_URL): to and subject, in order. */
const mails = () =>
  SERVER_LOG
    ? [...fs.readFileSync(SERVER_LOG, "utf8").matchAll(/\[email\] to=(\S+) subject="([^"]*)"/g)].map((m) => ({ to: m[1], subject: m[2] }))
    : [];
const mailsTo = (to, re) => mails().filter((m) => m.to === to && (!re || re.test(m.subject)));
const parseClock = (t) => t.trim().split(":").map(Number).reduce((a, n) => a * 60 + n, 0);
/** The wait figure in seconds: a "14:00" countdown, a held "12 min", or "Any moment". */
const waitSeconds = (t) => (/^Any moment$/.test(t.trim()) ? 0 : /^\d+ min$/.test(t.trim()) ? parseInt(t, 10) * 60 : parseClock(t));
/** Samples the wait for a while: it must never jump back up (the old countdown looped on every poll). */
async function neverGoesUp(page, ms) {
  const samples = [];
  const end = Date.now() + ms;
  while (Date.now() < end) {
    samples.push(waitSeconds(await page.getByTestId("wait").innerText()));
    await sleep(400);
  }
  return { ok: samples.every((v, i) => i === 0 || v <= samples[i - 1]), samples };
}

/** A real zone whose local time is now between 10:00 and 10:59, so the clinic day has room on both sides. */
function clinicZone() {
  const zones = [
    "Pacific/Pago_Pago", "Pacific/Honolulu", "America/Anchorage", "America/Los_Angeles", "America/Phoenix",
    "America/Chicago", "America/New_York", "America/Halifax", "America/Sao_Paulo", "America/Noronha",
    "Atlantic/Cape_Verde", "Africa/Abidjan", "Africa/Lagos", "Africa/Cairo", "Europe/Moscow", "Asia/Dubai",
    "Asia/Karachi", "Asia/Dhaka", "Asia/Bangkok", "Asia/Singapore", "Asia/Tokyo", "Australia/Brisbane",
    "Pacific/Guadalcanal", "Pacific/Fiji", "Pacific/Tongatapu", "Pacific/Kiritimati",
  ];
  const local = (tz) => {
    const p = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
    return Number(p.find((x) => x.type === "hour").value) * 60 + Number(p.find((x) => x.type === "minute").value);
  };
  return zones.map((tz) => ({ tz, m: local(tz) })).filter((z) => z.m >= 600 && z.m < 660).sort((a, b) => Math.abs(a.m - 600) - Math.abs(b.m - 600))[0];
}

async function cron(nowIso) {
  const res = await fetch(`${BASE}/api/cron/messages${nowIso ? `?now=${encodeURIComponent(nowIso)}` : ""}`, {
    headers: { Authorization: `Bearer ${CRON}` },
  });
  return res.json();
}

async function webhook(body) {
  const raw = JSON.stringify(body);
  const sig = "sha256=" + crypto.createHmac("sha256", APP_SECRET).update(raw).digest("hex");
  return fetch(`${BASE}/api/whatsapp/webhook`, { method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": sig }, body: raw });
}

(async () => {
  const stamp = Date.now().toString(36);
  const zone = clinicZone();
  if (!zone) throw new Error("no zone at about 10:00 right now");
  console.log(`clinic time zone ${zone.tz}, local ${Math.floor(zone.m / 60)}:${String(zone.m % 60).padStart(2, "0")}`);

  /* ---------- A clinic of our own ---------- */
  const email = `clinic.${stamp}@example.com`;
  const [user] = await sql`insert into users (email, name) values (${email}, 'Dr Desk') returning id`;
  const slug = `e2e-clinic-${stamp}`;
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, whatsapp_number, timezone, country, currency, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days)
    values ('business', ${user.id}, ${slug}, 'Shifa Clinic', '+923001234567', ${zone.tz}, 'PK', 'PKR', 0, 5, false, 60) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 0, 1440)`;
  const [doc] = await sql`insert into staff (business_id, name) values (${biz.id}, 'Dr Amina') returning id`;
  const [consult] = await sql`
    insert into services (business_id, slug, name, kind, duration_minutes, price_minor, deposit_minor)
    values (${biz.id}, 'consultation', 'GP consultation', 'one_on_one', 10, 0, 0) returning id`;
  const [review] = await sql`
    insert into services (business_id, slug, name, kind, duration_minutes, price_minor, deposit_minor, requires_approval)
    values (${biz.id}, 'specialist-review', 'Specialist review', 'one_on_one', 10, 0, 0, true) returning id`;
  await sql`insert into service_staff (service_id, staff_id) values (${consult.id}, ${doc.id}), (${review.id}, ${doc.id})`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;

  // Scheduler heartbeat, so the desk shows the scheduler as running.
  const first = await cron();
  check(first.setupRequired === false, "scheduler endpoint runs with the mock sender");
  check((await fetch(`${BASE}/api/cron/messages`)).status === 401, "scheduler endpoint refuses a call without CRON_SECRET");

  const browser = await chromium.launch();
  const watch = (pg, who) => {
    pg.on("pageerror", (e) => errors.push(`${who} pageerror: ${e.message}`));
    pg.on("console", (m) => {
      if (m.type() === "error" && !/404|Failed to load resource/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
  };
  const deskCtx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, timezoneId: zone.tz });
  await deskCtx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const o = await deskCtx.newPage();
  watch(o, "desk");

  /* ---------- Turn the queue on and set follow-ups in the UI ---------- */
  await o.goto(BASE + "/app/queue");
  check(await seen(o.getByText("The clinic queue is off.")), "queue page says it is off before it is turned on");
  check(!(await o.getByRole("link", { name: "Clinic queue" }).count()), "no Clinic queue nav item while it is off");
  await o.goto(BASE + "/app/settings");
  await o.getByRole("checkbox", { name: /Run a live queue/ }).check();
  await o.getByRole("button", { name: /Save/ }).first().click();
  check(
    await until(async () => (await sql`select clinic_queue_enabled, timezone from businesses where id = ${biz.id}`)[0].clinic_queue_enabled),
    "clinic queue turned on from Settings",
  );
  check((await sql`select timezone from businesses where id = ${biz.id}`)[0].timezone === zone.tz, "saving settings kept the clinic's time zone");
  await o.goto(BASE + `/app/services/${review.id}`);
  await o.getByLabel("WhatsApp follow-up").selectOption("14");
  await o.getByRole("button", { name: /Save/ }).first().click();
  check(
    await until(async () => (await sql`select follow_up_days from services where id = ${review.id}`)[0].follow_up_days === 14),
    "follow-up set to 14 days on the specialist review service",
  );
  check((await sql`select follow_up_days from services where id = ${consult.id}`)[0].follow_up_days === 7, "consultation keeps the 7-day default");

  /* ---------- Walk-ins #1–#13 (no WhatsApp consent) ---------- */
  async function walkIn(name, phone, time, { optIn = false, serviceId = consult.id, email } = {}) {
    await o.goto(BASE + "/app/bookings/new");
    await o.getByLabel("Client name").fill(name);
    await o.getByLabel("Mobile number").fill(phone);
    await o.getByLabel("Service").selectOption(serviceId);
    await o.getByLabel("Time").fill(time);
    if (email) await o.locator("#email").fill(email);
    if (optIn) await o.getByRole("checkbox", { name: /Patient agreed to WhatsApp updates/ }).check();
    await o.getByRole("button", { name: "Book it" }).click();
    await o.waitForURL("**/app?date=**", { timeout: 15000 });
    const [b] = await sql`select b.* from bookings b join clients c on c.id = b.client_id where b.business_id = ${biz.id} and c.name = ${name} order by b.created_at desc limit 1`;
    return b;
  }
  const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  // Thirteen 10-minute walk-ins back to back, the last one ending by now.
  const firstSlot = Math.floor(zone.m / 10) * 10 - 130;
  const PAST_MAIL = `past.${stamp}@example.com`;
  for (let i = 0; i < 13; i++) {
    await walkIn(`Walk-in ${i + 1}`, `0300 10000${String(i).padStart(2, "0")}`, hhmm(firstSlot + i * 10), i === 0 ? { email: PAST_MAIL } : {});
  }
  const tickets = await sql`select queue_ticket from bookings where business_id = ${biz.id} order by queue_ticket`;
  check(tickets.map((t) => t.queue_ticket).join(",") === "1,2,3,4,5,6,7,8,9,10,11,12,13", "walk-ins got tickets #1–#13 in order");

  /* ---------- Desk: see #1–#11 ---------- */
  await o.goto(BASE + "/app/queue");
  check(await seen(o.getByRole("link", { name: "Clinic queue" })), "Clinic queue nav item shows once it is on");
  const serving = o.getByTestId("desk-serving");
  async function callNext(n) {
    await o.getByRole("button", { name: `Call next (#${n})` }).click();
    return until(async () => (await serving.innerText().catch(() => "")).trim() === `#${n}`, 10000);
  }
  async function finish(n) {
    await o.getByRole("button", { name: "Finish visit" }).click();
    return until(async () => (await serving.innerText().catch(() => "")).trim() !== `#${n}`, 10000);
  }
  let advanced = true;
  for (let n = 1; n <= 11; n++) advanced = advanced && (await callNext(n)) && (await finish(n));
  check(advanced, "desk called and finished #1–#11");
  check(!sentTo("+92300100000").length && outbox().length === 0, "no WhatsApp messages to walk-ins without consent");

  /* ---------- Patient #14 books online on a phone, with WhatsApp updates ---------- */
  const PHONE14 = "+923335550014";
  const phoneCtx = await browser.newContext({ ...devices["Pixel 7"], timezoneId: zone.tz });
  const p = await phoneCtx.newPage();
  watch(p, "patient");
  await p.goto(`${BASE}/${slug}/consultation`);
  const slotBtn = p.locator("button", { hasText: /^\d{1,2}:\d{2}/ }).first();
  await slotBtn.waitFor();
  await slotBtn.click();
  await p.getByRole("button", { name: "Continue" }).click();
  await p.getByLabel("Your name").fill("Patient Fourteen");
  await p.getByLabel("WhatsApp number").fill(PHONE14);
  const MAIL14 = `fourteen.${stamp}@example.com`;
  await p.getByLabel("Email").fill(MAIL14);
  const optBox = p.getByRole("checkbox", { name: /Send me WhatsApp updates/ });
  check(!(await optBox.isChecked()), "WhatsApp opt-in is unchecked by default");
  await optBox.check();
  await p.getByRole("button", { name: "Confirm booking" }).click();
  await p.waitForURL("**/b/**");
  const token14 = new URL(p.url()).pathname.split("/")[2];
  const [b14] = await sql`select * from bookings where manage_token = ${token14}`;
  check(b14.queue_ticket === 14 && b14.whatsapp_opt_in === true, "online patient got ticket #14 with consent stored");
  check((await p.getByTestId("your-ticket").innerText()).trim() === "#14", "phone shows Your ticket #14");
  check((await p.getByTestId("ahead").innerText()).trim() === "2 people", "phone shows 2 people ahead (#12, #13)");
  // Nobody is being seen yet: the wait must stay steady across polls, not count down and loop back up.
  const idle = await neverGoesUp(p, 7500);
  check(idle.ok, `wait never jumps back up while nobody is being seen (${[...new Set(idle.samples)].join(", ")} s)`);

  const ticketMsg = await until(() => sentTo(PHONE14, "queue_ticket")[0], 10000);
  check(!!ticketMsg && ticketMsg.body[2] === "14" && ticketMsg.buttonUrlSuffix === `b/${token14}`, "WhatsApp confirmation carries ticket #14 and the live queue link");
  check(ticketMsg?.template === "calbuz_queue_ticket" && ticketMsg?.body[0] === "Shifa Clinic", "confirmation uses the calbuz_queue_ticket template");

  let navigations = 0;
  p.on("framenavigated", (f) => {
    if (f === p.mainFrame()) navigations++;
  });

  /* ---------- Desk calls #12 while #14 watches ---------- */
  await callNext(12);
  check(await until(async () => (await p.getByTestId("now-serving").innerText()).trim() === "#12", 10000), "phone shows Now serving #12 without a reload");
  check((await p.getByTestId("ahead").innerText()).trim() === "2 people", "the patient being seen counts as ahead (2 people)");
  const w1 = parseClock(await p.getByTestId("wait").innerText());
  check(w1 >= 18 * 60 && w1 <= 20 * 60, `estimate is the rest of #12 plus #13 (≈20:00, got ${await p.getByTestId("wait").innerText()})`);
  await sleep(2100);
  const w1b = parseClock(await p.getByTestId("wait").innerText());
  check(w1b <= w1 - 1 && w1b >= w1 - 4, "countdown ticks every second");
  const serving12 = await neverGoesUp(p, 7500);
  check(serving12.ok, "countdown keeps going down across polls while #12 is seen");
  await p.screenshot({ path: SHOTS + "/patient-waiting-light.png", fullPage: true });
  await o.screenshot({ path: SHOTS + "/desk-light.png", fullPage: true });

  /* ---------- +10 min ---------- */
  await o.getByRole("button", { name: "+10 min" }).click();
  check(
    await until(async () => parseClock(await p.getByTestId("wait").innerText()) >= w1b + 9 * 60, 10000),
    "+10 min raises the patient's wait without a reload",
  );
  check(await seen(p.getByTestId("delay")), "phone says the doctor is running late");
  check(navigations === 0, "patient page never reloaded");
  check((await job(b14.id, "turn_alert")).status === "pending", "no turn alert yet at ~30 min");

  /* ---------- Advance the line: one turn alert ---------- */
  await finish(12);
  await callNext(13);
  await sleep(1500);
  check((await job(b14.id, "turn_alert")).status === "pending", "still no turn alert at ~20 min (10 left + 10 late)");
  await o.getByRole("button", { name: "Clear" }).click();
  const alertJob = await until(async () => {
    const j = await job(b14.id, "turn_alert");
    return j.status === "sent" ? j : null;
  }, 15000);
  check(!!alertJob, "turn alert sent once the estimate reached 15 minutes");
  const alerts = sentTo(PHONE14, "turn_alert");
  check(alerts.length === 1, `exactly one turn alert (got ${alerts.length})`);
  check(alerts[0]?.template === "calbuz_turn_alert" && Number(alerts[0]?.body[1]) <= 15 && alerts[0]?.buttonUrlSuffix === `b/${token14}`, "turn alert says the minutes and links the live queue");

  await finish(13);
  check(await until(async () => (await p.getByTestId("queue-headline").innerText()).includes("You’re next"), 10000), "phone shows You’re next at zero ahead");
  await callNext(14);
  check(await until(async () => (await p.getByTestId("queue-headline").innerText()).includes("It’s your turn"), 10000), "phone shows It’s your turn when the desk calls #14");
  await p.screenshot({ path: SHOTS + "/patient-called-light.png", fullPage: true });
  check(sentTo(PHONE14, "turn_alert").length === 1, "still exactly one turn alert after the call");
  await finish(14);
  check(await until(async () => (await p.getByTestId("queue-headline").innerText()).includes("visit is complete"), 10000), "phone shows the visit is complete");
  const fu14 = await job(b14.id, "follow_up");
  const [{ queue_completed_at: done14 }] = await sql`select queue_completed_at from bookings where id = ${b14.id}`;
  check(!!fu14 && Math.abs(new Date(fu14.due_at) - (new Date(done14).getTime() + 7 * 864e5)) < 3600e3 * 2, "follow-up timer starts at completion, due in 7 days (same clinic time)");

  /* ---------- Other cases ---------- */
  // Opt-out on the booking page.
  const PHONE_OUT = "+923335550015";
  const MAIL_WALKIN = `omar.${stamp}@example.com`;
  const bOut = await walkIn("Opt Out Omar", PHONE_OUT, "12:00", { optIn: true, email: MAIL_WALKIN });
  await until(() => sentTo(PHONE_OUT, "queue_ticket").length, 10000);
  check(sentTo(PHONE_OUT, "queue_ticket").length === 1, "walk-in with consent gets the ticket message");
  const pOut = await phoneCtx.newPage();
  watch(pOut, "patient-optout");
  await pOut.goto(`${BASE}/b/${bOut.manage_token}`);
  await pOut.getByTestId("whatsapp-updates").getByRole("button", { name: "Turn off" }).click();
  check(await seen(pOut.getByText("WhatsApp updates are off")), "patient turns WhatsApp updates off on the booking page");
  await pOut.screenshot({ path: SHOTS + "/patient-optout-light.png", fullPage: true });

  // STOP reply.
  const PHONE_STOP = "+923335550016";
  const bStop = await walkIn("Stop Sara", PHONE_STOP, "12:10", { optIn: true });
  // Cancellation.
  const PHONE_CANCEL = "+923335550017";
  const bCancel = await walkIn("Cancel Kamal", PHONE_CANCEL, "12:20", { optIn: true });
  // No-show.
  const PHONE_NS = "+923335550018";
  const bNs = await walkIn("Noshow Nadia", PHONE_NS, "12:30", { optIn: true });
  // Rebooked before the follow-up.
  const PHONE_RE = "+923335550019";
  const bRe = await walkIn("Rebook Rehan", PHONE_RE, "12:40", { optIn: true });

  // Approval needed + 14-day follow-up: books online.
  const PHONE_14D = "+923335550020";
  const p14 = await phoneCtx.newPage();
  watch(p14, "patient-14d");
  await p14.goto(`${BASE}/${slug}/specialist-review`);
  const slot2 = p14.locator("button", { hasText: /^\d{1,2}:\d{2}/ }).first();
  await slot2.waitFor();
  await slot2.click();
  await p14.getByRole("button", { name: "Continue" }).click();
  await p14.getByLabel("Your name").fill("Fourteen Faisal");
  await p14.getByLabel("WhatsApp number").fill(PHONE_14D);
  const MAIL_14D = `faisal.${stamp}@example.com`;
  await p14.getByLabel("Email").fill(MAIL_14D);
  await p14.getByRole("checkbox", { name: /Send me WhatsApp updates/ }).check();
  await p14.getByRole("button", { name: "Request booking" }).click();
  await p14.waitForURL("**/b/**");
  const [b14d0] = await sql`select * from bookings where manage_token = ${new URL(p14.url()).pathname.split("/")[2]}`;
  check(b14d0.status === "pending_approval" && b14d0.queue_ticket === null, "a request awaiting approval gets no ticket");
  check(await seen(p14.getByText("You’ll get a queue ticket once your visit is confirmed.")), "its page says the ticket comes on confirmation");
  await o.goto(BASE + "/app/queue");
  check(await seen(o.getByText(/1 request awaiting approval isn’t in the line yet/)), "desk notes the request outside the line");
  check(!sentTo(PHONE_14D).length, "no WhatsApp message before approval");
  await o.goto(BASE + "/app/bookings?view=pending");
  await o.getByRole("button", { name: "Approve" }).first().click();
  const b14d = await until(async () => {
    const [r] = await sql`select * from bookings where id = ${b14d0.id}`;
    return r.queue_ticket ? r : null;
  });
  check(!!b14d && b14d.status === "confirmed", `approval issues a ticket (#${b14d?.queue_ticket})`);

  /* ---------- Confirmation emails ---------- */
  if (SERVER_LOG) {
    await until(() => mailsTo(MAIL_14D, /^Confirmed:/).length, 10000);
    check(mailsTo(MAIL14, /^Confirmed: GP consultation/).length === 1, "online booking: one confirmation email to the patient");
    check(mailsTo(email, /^Booked: GP consultation/).length === 1, "online booking: one note to the clinic owner");
    check(mailsTo(MAIL_WALKIN, /^Confirmed: GP consultation/).length === 1, "walk-in with an email gets a confirmation email");
    check(mailsTo(PAST_MAIL).length === 0, "walk-in entered after the visit gets no email");
    check(mailsTo(MAIL_14D, /^Request: Specialist review/).length === 1, "request: the patient is told it was sent");
    check(mailsTo(MAIL_14D, /^Confirmed: Specialist review/).length === 1, "approval: the patient gets one confirmation email");
    check(mailsTo(email, /^Request: Specialist review/).length === 1 && mailsTo(email, /Specialist review/).length === 1, "approval sends the owner no second email");
    const log = fs.readFileSync(SERVER_LOG, "utf8");
    const block = log.slice(log.indexOf(`to=${MAIL14} `), log.indexOf(`to=${MAIL14} `) + 900);
    check(/Queue ticket: #14/.test(block) && new RegExp(`/b/${token14}`).test(block), "confirmation email shows queue ticket #14 and the booking link");
  } else console.log("skip: email checks (set SERVER_LOG)");
  check(!!(await until(() => sentTo(PHONE_14D, "queue_ticket")[0], 10000)), "ticket message sent after approval");

  // STOP from WhatsApp (signed webhook); an unsigned one is refused.
  const stopBody = { entry: [{ changes: [{ value: { messages: [{ from: PHONE_STOP.slice(1), type: "text", text: { body: "STOP" } }] } }] }] };
  check(
    (await fetch(`${BASE}/api/whatsapp/webhook`, { method: "POST", body: JSON.stringify(stopBody), headers: { "Content-Type": "application/json" } })).status === 401,
    "unsigned webhook call refused",
  );
  check((await webhook(stopBody)).ok, "signed STOP reply accepted");
  check((await sql`select count(*)::int as n from whatsapp_opt_outs where phone = ${PHONE_STOP} and business_id is null`)[0].n === 1, "STOP records an opt-out for that number");

  // Cancel from the booking page.
  const pC = await phoneCtx.newPage();
  await pC.goto(`${BASE}/b/${bCancel.manage_token}`);
  await pC.getByRole("button", { name: "Cancel booking" }).click();
  await pC.getByRole("button", { name: "Yes, cancel" }).click();
  check(await seen(pC.getByText("This booking is cancelled")), "patient cancels from the booking page");

  // Desk: serve the rest by ticket.
  await o.goto(BASE + "/app/queue");
  const row = (n) => o.getByTestId("desk-waiting").filter({ hasText: `#${n}` });
  check(!(await row(bCancel.queue_ticket).count()), "cancelled ticket left the desk line");
  async function serve(n) {
    await row(n).getByRole("button", { name: "Call" }).click();
    await until(async () => (await serving.innerText().catch(() => "")).trim() === `#${n}`, 10000);
    await finish(n);
  }
  await serve(bOut.queue_ticket);
  await serve(bStop.queue_ticket);
  await row(bNs.queue_ticket).getByRole("button", { name: "No-show" }).click();
  await until(async () => !(await row(bNs.queue_ticket).count()), 10000);
  await serve(bRe.queue_ticket);
  await serve(b14d.queue_ticket);
  await o.goto(BASE + "/app/queue");
  await o.getByText(/^Completed \d+/).click();
  await o.screenshot({ path: SHOTS + "/desk-done-light.png", fullPage: true });

  // Rebook Rehan books again online (same name and number) before the follow-up.
  const pR = await phoneCtx.newPage();
  await pR.goto(`${BASE}/${slug}/consultation`);
  const slot3 = pR.locator("button", { hasText: /^\d{1,2}:\d{2}/ }).nth(3);
  await slot3.waitFor();
  await slot3.click();
  await pR.getByRole("button", { name: "Continue" }).click();
  await pR.getByLabel("Your name").fill("Rebook Rehan");
  await pR.getByLabel("WhatsApp number").fill(PHONE_RE);
  await pR.getByRole("button", { name: "Confirm booking" }).click();
  await pR.waitForURL("**/b/**");
  check(true, "patient booked a follow-up visit themselves");

  check(!(await job(bOut.id, "follow_up")), "no follow-up queued after opting out on the booking page");
  check(!(await job(bNs.id, "follow_up")), "no follow-up queued for a no-show");
  check(!(await job(bCancel.id, "follow_up")), "no follow-up queued for a cancellation");

  /* ---------- Test clock: +7 days ---------- */
  const due7 = new Date(fu14.due_at);
  let r = await cron(new Date(due7.getTime() - 60_000).toISOString());
  check(sentTo(PHONE14, "follow_up").length === 0, "no follow-up a minute before day 7");
  r = await cron(new Date(due7.getTime() + 60_000).toISOString());
  console.log("  cron +7d:", JSON.stringify(r));
  const f14 = sentTo(PHONE14, "follow_up");
  check(f14.length === 1, `exactly one follow-up at day 7 (got ${f14.length})`);
  check(f14[0]?.template === "calbuz_follow_up" && f14[0]?.buttonUrlSuffix === `${slug}/consultation?ref=follow_up`, "follow-up button opens the same service");
  r = await cron(new Date(due7.getTime() + 120_000).toISOString());
  check(sentTo(PHONE14, "follow_up").length === 1, "a second scheduler run sends no duplicate");
  check((await job(bStop.id, "follow_up"))?.reason === "opted_out" && !sentTo(PHONE_STOP, "follow_up").length, "STOP reply suppresses the follow-up");
  check((await job(bRe.id, "follow_up"))?.reason === "rebooked" && !sentTo(PHONE_RE, "follow_up").length, "follow-up suppressed when the patient already rebooked");
  check((await job(bCancel.id, "turn_alert"))?.status === "skipped" && !sentTo(PHONE_CANCEL, "turn_alert").length, "cancelled visit's turn alert is skipped");
  check(!sentTo(PHONE_NS, "turn_alert").length || sentTo(PHONE_NS, "turn_alert").length === 1, "no-show got at most its one turn alert");
  check((await job(b14d.id, "follow_up"))?.status === "pending" && !sentTo(PHONE_14D, "follow_up").length, "14-day follow-up still waiting at day 7");

  // The rebook link works.
  const rebook = await phoneCtx.newPage();
  await rebook.goto(`${BASE}/${f14[0]?.buttonUrlSuffix}`);
  check(await seen(rebook.getByText("GP consultation")), "rebook link opens the GP consultation booking page");
  check(await seen(rebook.locator("button", { hasText: /^\d{1,2}:\d{2}/ })), "rebook page offers times");

  /* ---------- Test clock: +14 days ---------- */
  const due14 = new Date((await job(b14d.id, "follow_up")).due_at);
  const [{ queue_completed_at: done14d }] = await sql`select queue_completed_at from bookings where id = ${b14d.id}`;
  check(Math.abs(due14 - (new Date(done14d).getTime() + 14 * 864e5)) < 3600e3 * 2, "specialist review follow-up due 14 days after completion");
  await cron(new Date(due14.getTime() + 60_000).toISOString());
  await cron(new Date(due14.getTime() + 120_000).toISOString());
  const f14d = sentTo(PHONE_14D, "follow_up");
  check(f14d.length === 1 && f14d[0].buttonUrlSuffix === `${slug}/specialist-review?ref=follow_up`, "exactly one 14-day follow-up, linking the same service");
  check(!sentTo(PHONE_OUT, "turn_alert").length && !sentTo(PHONE_OUT, "follow_up").length, "nothing more to the patient who opted out on the page");

  /* ---------- Every message is sent once ---------- */
  const dup = await sql`select dedupe_key, count(*)::int as n from message_jobs where business_id = ${biz.id} group by dedupe_key having count(*) > 1`;
  check(dup.length === 0, "one job per message and booking");
  const ids = outbox().map((m) => `${m.kind}:${m.to}`);
  check(new Set(ids).size === ids.length, "no message reached a patient twice");

  /* ---------- Dark mode ---------- */
  const darkPhone = await browser.newContext({ ...devices["Pixel 7"], timezoneId: zone.tz, colorScheme: "dark" });
  const dp = await darkPhone.newPage();
  await dp.goto(`${BASE}/b/${b14.manage_token}`);
  await dp.screenshot({ path: SHOTS + "/patient-complete-dark.png", fullPage: true });
  const darkDesk = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, colorScheme: "dark", timezoneId: zone.tz });
  await darkDesk.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const dd = await darkDesk.newPage();
  await dd.goto(BASE + "/app/queue");
  await dd.getByText(/^Completed \d+/).click();
  await dd.screenshot({ path: SHOTS + "/desk-done-dark.png", fullPage: true });

  /* ---------- Admin ---------- */
  const [owner] = await sql`select id from users where email = 'demo@calbuz.com'`;
  if (owner) {
    const at = crypto.randomBytes(32).toString("base64url");
    await sql`insert into sessions (id, user_id, expires_at, auth_method, verified_email)
              values (${crypto.createHash("sha256").update(at).digest("hex")}, ${owner.id}, now() + interval '1 day', 'google', 'demo@calbuz.com')`;
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
    await adminCtx.addCookies([{ name: "calbuz_session", value: at, url: BASE, httpOnly: true, sameSite: "Lax" }]);
    const ap = await adminCtx.newPage();
    watch(ap, "admin");
    await ap.goto(BASE + "/admin/queue");
    check(await seen(ap.getByRole("heading", { name: "Clinic queue" })), "admin Clinic queue page loads");
    check(await seen(ap.getByText("Pending messages")) && (await seen(ap.getByText("Send failures"))), "admin shows pending messages and send failures");
    const text = await ap.locator("main").innerText();
    check(!/Patient Fourteen|Rebook Rehan|3335550014/.test(text), "admin queue page shows no patient names or numbers");
    await ap.screenshot({ path: SHOTS + "/admin-queue.png", fullPage: true });
    await ap.goto(BASE + "/admin/health");
    check(await seen(ap.getByText("WhatsApp sender")) && (await seen(ap.getByText("Message scheduler"))), "health lists the WhatsApp sender and the scheduler");
    await adminCtx.close();
  } else console.log("skip: no demo@calbuz.com user for the admin check (run npm run db:seed)");

  const leaked = await sql`select count(*)::int as n from activity_events where business_id = ${biz.id} and (metadata::text ilike '%3335550%' or metadata::text ilike '%Patient Fourteen%')`;
  check(leaked[0].n === 0, "activity log holds no patient numbers or names");

  await browser.close();
  await sql.end();
  console.log(errors.length ? `\n${errors.length} problem(s):\n- ${errors.join("\n- ")}` : "\nAll clinic queue checks passed.");
  process.exit(errors.length ? 1 : 0);
})().catch(async (e) => {
  console.error(e);
  await sql.end().catch(() => {});
  process.exit(1);
});
