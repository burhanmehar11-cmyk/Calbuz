/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for custom email reminders and follow-ups: the owner picks
 * when reminders go and what they say, the reminders job sends each once at
 * its time (moving the clock with ?now=), and Free plans keep one plain reminder.
 * Needs a server on a LOCAL database with CALBUZ_TEST_CLOCK=1 and CRON_SECRET,
 * and its log:
 *
 *   SERVER_LOG=/tmp/server.log CRON_SECRET=… BASE_URL=http://localhost:3000 npm run test:e2e:email-reminders
 */
require("dotenv/config");
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/email-reminders";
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


const CRON = process.env.CRON_SECRET;
if (!CRON || !SERVER_LOG) {
  console.error("Set CRON_SECRET and SERVER_LOG.");
  process.exit(1);
}
const cron = async (now) => {
  const res = await fetch(`${BASE}/api/cron/reminders?now=${encodeURIComponent(now.toISOString())}`, { headers: { Authorization: `Bearer ${CRON}` } });
  if (!res.ok) throw new Error(`cron answered ${res.status}`);
  return res.json();
};
/** Every logged email to this address: subject and text. */
const mails = (to) =>
  serverLog()
    .split("[email] to=")
    .slice(1)
    .filter((m) => m.startsWith(`${to} `))
    .map((m) => ({ subject: (m.match(/subject="([^"]*)"/) || [])[1], text: m.slice(0, 2500) }));

(async () => {
  const stamp = Date.now().toString(36);
  const [user] = await sql`insert into users (email, name) values (${`owner.mail.${stamp}@example.com`}, 'Owner Mail') returning id`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode)
    values ('starter', ${user.id}, ${`e2e-mail-${stamp}`}, 'Mail Studio', 'UTC', 'GB', 'GBP', 'email') returning id`;
  const [svc] = await sql`insert into services (business_id, slug, name, kind, duration_minutes) values (${biz.id}, 'session', 'Session', 'one_on_one', 30) returning id`;

  let code = 7000;
  const H = 3_600_000;
  const base = new Date(Math.ceil((Date.now() + 2 * 24 * H) / H) * H); // a clean hour, two days out
  async function booking(name, startAt) {
    const mail = `${name.toLowerCase()}.${stamp}@example.com`;
    const [cl] = await sql`insert into clients (business_id, name, email) values (${biz.id}, ${name}, ${mail}) returning id`;
    const [b] = await sql`
      insert into bookings (business_id, service_id, client_id, code, manage_token, start_at, end_at, status, source, confirmation_email_at, owner_notified_at, created_at)
      values (${biz.id}, ${svc.id}, ${cl.id}, ${code++}, ${crypto.randomBytes(16).toString("base64url")}, ${startAt}, ${new Date(startAt.getTime() + 30 * 60_000)},
              'confirmed', 'online', now(), now(), now() - interval '3 days')
      returning id`;
    return { id: b.id, mail, start: startAt, kinds: async () => (await sql`select kind from booking_email_sends where booking_id = ${b.id} order by kind`).map((r) => r.kind) };
  }

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, timezoneId: "UTC" });
  await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const o = await ctx.newPage();
  o.on("pageerror", (e) => errors.push(`owner pageerror: ${e.message}`));

  /* ---------- Owner sets two reminders with their own words, and a follow-up ---------- */
  await o.goto(`${BASE}/app/reminders`);
  const box = o.getByTestId("email-settings");
  check(await seen(box.getByText("Email reminders 1 day before")), "default: one reminder a day before");
  await box.locator("summary").click();
  await o.locator("#minutesBefore-0").selectOption("1440");
  const r1 = o.getByTestId("reminder-1");
  await r1.getByLabel(/Subject/).fill("Tomorrow: [service] at [time]");
  await r1.getByLabel(/Message/).fill("Hi [name], please bring your notes.");
  await o.locator("#minutesBefore-1").selectOption("60");
  await o.locator("#followUpAfter").selectOption("1440");
  await o.getByTestId("follow-up-email").getByLabel(/^Message/).fill("Thanks [name]! Leave a review: https://example.com/review");
  await o.getByRole("button", { name: "Save emails" }).click();
  const saved = await until(async () => {
    const [b] = await sql`select email_reminders, follow_up_email from businesses where id = ${biz.id}`;
    return b.email_reminders.length === 2 && b.follow_up_email ? b : null;
  });
  check(
    !!saved && saved.email_reminders[0].minutesBefore === 1440 && saved.email_reminders[0].subject === "Tomorrow: [service] at [time]" && saved.email_reminders[1].minutesBefore === 60,
    "two reminders saved with their wording",
  );
  check(saved?.follow_up_email?.minutesAfter === 1440 && /review/.test(saved.follow_up_email.message), "follow-up saved");
  await o.reload();
  check(await seen(o.getByText(/Email reminders 1 day before and 1 hour before · follow-up 1 day after/)), "summary lists both reminders and the follow-up");
  await o.getByTestId("email-settings").locator("summary").click();
  await o.screenshot({ path: `${SHOTS}/01-settings.png`, fullPage: true });

  /* ---------- Each reminder goes once, at its time ---------- */
  const ada = await booking("Ada", base);
  await cron(new Date(base.getTime() - 30 * H));
  check(mails(ada.mail).length === 0, "nothing 30 hours before");
  await cron(new Date(base.getTime() - 23 * H));
  let got = mails(ada.mail);
  check(got.length === 1 && /^Tomorrow: Session at /.test(got[0].subject || ""), "day-before reminder with the custom subject");
  check(got[0] && got[0].text.includes("Hi Ada, please bring your notes."), "custom message with the client's name");
  await cron(new Date(base.getTime() - 22 * H));
  check(mails(ada.mail).length === 1, "not sent twice");
  await cron(new Date(base.getTime() - 0.5 * H));
  got = mails(ada.mail);
  check(got.length === 2 && /^Reminder: Session,/.test(got[1].subject || ""), "hour-before reminder with CalBuz's wording");
  check(JSON.stringify(await ada.kinds()) === JSON.stringify(["reminder:1440", "reminder:60"]), "both reminders recorded");

  /* ---------- Follow-up the day after ---------- */
  await cron(new Date(base.getTime() + 2 * H));
  check(mails(ada.mail).length === 2, "no follow-up straight after the visit");
  await cron(new Date(base.getTime() + 25 * H));
  got = mails(ada.mail);
  check(got.length === 3 && /^Thank you from Mail Studio/.test(got[2].subject || "") && got[2].text.includes("Thanks Ada! Leave a review") && got[2].text.includes("Book again"), "follow-up with the owner's message and Book again");

  /* ---------- No-shows get no follow-up ---------- */
  const bo = await booking("Bo", new Date(base.getTime() + 2 * H));
  await sql`update bookings set attendance = 'no_show' where id = ${bo.id}`;
  await cron(new Date(base.getTime() + 28 * H));
  check(!mails(bo.mail).some((m) => /^Thank you/.test(m.subject || "")), "no-show gets no follow-up");

  /* ---------- Several due at once: only the closest goes ---------- */
  const cy = await booking("Cy", new Date(base.getTime() + 24 * H));
  await cron(new Date(base.getTime() + 23.5 * H));
  got = mails(cy.mail);
  check(got.length === 1 && /^Reminder: Session,/.test(got[0].subject || ""), "only the hour-before reminder when both are due");
  check(JSON.stringify(await cy.kinds()) === JSON.stringify(["reminder:1440", "reminder:60"]), "the missed day-before reminder is marked done");

  /* ---------- A third booking on its own day ---------- */
  const di = await booking("Di", new Date(base.getTime() + 48 * H));
  await cron(new Date(base.getTime() + 25 * H));
  check(mails(di.mail).length === 1, "Di's day-before reminder sent");

  /* ---------- Free: one reminder, CalBuz's wording, no follow-up ---------- */
  await sql`update businesses set plan = 'free' where id = ${biz.id}`;
  const ed = await booking("Ed", new Date(base.getTime() + 72 * H));
  await cron(new Date(base.getTime() + 49 * H));
  got = mails(ed.mail);
  check(got.length === 1 && /^Reminder: Session,/.test(got[0].subject || "") && !got[0].text.includes("bring your notes"), "Free: the first reminder with CalBuz's wording");
  await cron(new Date(base.getTime() + 71.5 * H));
  check(mails(ed.mail).length === 1, "Free: the second reminder doesn't go");
  await cron(new Date(base.getTime() + 97 * H));
  check(!mails(ed.mail).some((m) => /^Thank you/.test(m.subject || "")), "Free: no follow-up");
  await o.goto(`${BASE}/app/reminders`);
  await o.getByTestId("email-settings").locator("summary").click();
  check((await o.getByTestId("reminder-2").count()) === 0 && (await o.getByTestId("reminder-1").getByLabel(/Subject/).count()) === 0, "Free: one reminder, no wording fields");
  check(await seen(o.getByTestId("follow-up-email").getByRole("link", { name: "Upgrade to Pro" })), "Free: follow-up offers Pro");
  await o.locator("#minutesBefore-0").selectOption("120");
  await o.getByRole("button", { name: "Save emails" }).click();
  const freeSaved = await until(async () => {
    const [b] = await sql`select email_reminders, follow_up_email from businesses where id = ${biz.id}`;
    return b.email_reminders.length === 1 && b.email_reminders[0].minutesBefore === 120 ? b : null;
  });
  check(!!freeSaved && freeSaved.follow_up_email === null, "Free: can move the one reminder to 2 hours before");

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
