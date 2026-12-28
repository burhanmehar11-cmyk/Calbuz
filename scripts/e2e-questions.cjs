/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for booking questions (custom fields): every answer type in the
 * service editor, on the booking form, and in what the owner sees afterwards.
 * Runs against a server on a LOCAL database:
 *
 *   BASE_URL=http://localhost:3000 SERVER_LOG=... npm run test:e2e:questions
 */
require("dotenv/config");
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SERVER_LOG = process.env.SERVER_LOG;
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/questions";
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
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}

(async () => {
  const stamp = Date.now().toString(36);
  const ownerEmail = `owner.q.${stamp}@example.com`;
  const [user] = await sql`insert into users (email, name) values (${ownerEmail}, 'Owner Q') returning id`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;
  const slug = `e2e-q-${stamp}`;
  // The Free plan: every question type is on it.
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days)
    values ('free', ${user.id}, ${slug}, 'Question Studio', 'UTC', 'GB', 'GBP', 'email', 0, 60, false, 30) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 540, 1020)`;
  const [service] = await sql`insert into services (business_id, slug, name, kind, duration_minutes) values (${biz.id}, 'session', 'Session', 'one_on_one', 60) returning id`;

  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const watch = (pg, who) => {
    pg.on("pageerror", (e) => errors.push(`${who} pageerror: ${e.message}`));
    pg.on("console", (m) => {
      if (m.type() === "error" && !/404|403|Failed to load resource/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
  };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "UTC" });
  await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const o = await ctx.newPage();
  watch(o, "owner");

  /* ---------- The editor ---------- */
  await o.goto(`${BASE}/app/services/${service.id}`);
  const editor = o.getByTestId("booking-questions");
  const add = async (label, type, { required = false, choices } = {}) => {
    await editor.getByRole("button", { name: "Add a question" }).click();
    const n = await editor.getByLabel("Answer type").count();
    await editor.getByLabel(`Question ${n}`, { exact: true }).fill(label);
    await editor.getByLabel("Answer type").nth(n - 1).selectOption({ label: type });
    if (choices !== undefined) await editor.getByLabel("Choices").last().fill(choices);
    if (required) await editor.getByRole("checkbox").nth(n - 1).check();
  };
  await add("Any allergies?", "Short answer");
  await add("What should we work on?", "Paragraph", { required: true });
  await add("How did you hear about us?", "Choose one", { choices: "Friend, Search, Instagram" });
  await add("Focus areas", "Choose several", { required: true, choices: "Neck" });
  await o.getByLabel("Name", { exact: true }).fill("Session with questions");
  await o.locator("#description").fill("Typed before the mistake");
  await o.getByRole("button", { name: "Save changes" }).click();
  check(await seen(o.getByText('Give "Focus areas" at least two choices.')), "a list with one choice is refused, naming the question");
  check(
    (await o.getByLabel("Name", { exact: true }).inputValue()) === "Session with questions" && (await o.locator("#description").inputValue()) === "Typed before the mistake",
    "what the owner typed is still there after the error",
  );
  check((await editor.getByLabel("Answer type").count()) === 4, "the questions are still there after the error");
  await editor.getByLabel("Choices").last().fill("Neck, Back, Legs");
  await add("I agree to arrive 10 minutes early", "Tick box", { required: true });
  await add("How many people?", "Number", { required: true });
  await add("When is your event?", "Date");
  await add("Emergency contact", "Phone number");
  await add("Your website", "Web link");
  await add("First visit", "Tick box");
  check((await editor.getByRole("button", { name: "Add a question" }).count()) === 0, "ten questions is the most a service can ask");
  await o.screenshot({ path: `${SHOTS}/editor.png`, fullPage: true });
  await o.getByRole("button", { name: "Save changes" }).click();
  const saved = await until(async () => {
    const [r] = await sql`select name, description, questions from services where id = ${service.id}`;
    return r.questions.length === 10 ? r : null;
  });
  check(saved?.name === "Session with questions" && saved.description === "Typed before the mistake", "the service saves with ten questions");
  check(
    saved?.questions.map((q) => q.type).join() === "text,textarea,select,multiselect,checkbox,number,date,phone,url,checkbox",
    "each question keeps its type",
  );
  check(saved?.questions[3].options.join() === "Neck,Back,Legs", "choices are saved in order");

  /* ---------- The booking form, on a phone ---------- */
  const guest = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: "UTC" });
  const c = await guest.newPage();
  watch(c, "client");
  const from = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const { days } = await (await fetch(`${BASE}/api/availability?b=${slug}&s=session&from=${from}&days=2`)).json();
  await c.goto(`${BASE}/${slug}/session?start=${encodeURIComponent(days[0].slots[1].start)}`);
  const go = c.getByRole("button", { name: "Continue" });
  if (await seen(go, 4000)) await go.click();
  await c.getByLabel("Your name").fill("Casey Client");
  await c.locator("#email").fill(`casey.${stamp}@example.com`);
  const book = c.getByRole("button", { name: "Confirm booking" });
  await c.getByLabel("What should we work on?").fill("Posture\nand balance");
  await c.getByLabel("How did you hear about us?").selectOption("Search");
  await c.getByLabel("I agree to arrive 10 minutes early").check();
  await c.getByLabel("How many people?").fill("3");
  await book.click();
  await sleep(600);
  check(c.url().includes("/session") && (await c.getByLabel("Neck").evaluate((el) => el.validity.valueMissing)), "a required list needs at least one choice before it sends");
  await c.getByLabel("Legs").check();
  await c.getByLabel("Neck").check();
  check(await c.getByLabel("Back").evaluate((el) => el.validity.valid), "ticking one is enough");
  await c.getByLabel("When is your event?").fill("2027-09-04");
  await c.getByLabel("Emergency contact").fill("12");
  await c.getByLabel("Your website").fill("example.com/me");
  await c.screenshot({ path: `${SHOTS}/form-phone.png`, fullPage: true });
  await book.click();
  check(await seen(c.getByText("Please enter a valid phone number for: Emergency contact")), "a wrong phone number is explained");
  check(
    (await c.getByLabel("Your website").inputValue()) === "example.com/me" && (await c.getByLabel("Legs").isChecked()) && (await c.getByLabel("Your name").inputValue()) === "Casey Client",
    "the client's other answers are kept after the error",
  );
  // A landline is fine here: this number is only for reference.
  await c.getByLabel("Emergency contact").fill("020 7946 0958");
  await book.click();
  await c.waitForURL("**/b/**", { timeout: 15000 });
  const [booking] = await sql`select answers from bookings where business_id = ${biz.id}`;
  const expected = {
    "What should we work on?": "Posture\nand balance",
    "How did you hear about us?": "Search",
    "Focus areas": "Neck, Legs",
    "I agree to arrive 10 minutes early": "Yes",
    "How many people?": "3",
    "When is your event?": "4 Sept 2027",
    "Emergency contact": "+44 20 7946 0958",
    "Your website": "https://example.com/me",
    "First visit": "No",
  };
  const got = Object.fromEntries(Object.entries(booking.answers).map(([k, v]) => [k, v.replaceAll("\r\n", "\n").replace("4 Sep 2027", "4 Sept 2027")]));
  check(JSON.stringify(Object.entries(got).sort()) === JSON.stringify(Object.entries(expected).sort()), `answers are saved tidily (${JSON.stringify(got)})`);

  /* ---------- What the owner sees ---------- */
  await o.goto(`${BASE}/app?date=${days[0].slots[1].start.slice(0, 10)}`);
  check(await seen(o.getByText("Neck, Legs")), "the owner sees the answers on the booking");
  const link = o.getByRole("link", { name: "https://example.com/me" });
  check((await seen(link)) && /nofollow/.test((await link.first().getAttribute("rel")) ?? ""), "a web link answer opens in a new tab");
  await o.screenshot({ path: `${SHOTS}/owner.png`, fullPage: true });
  const mail = await until(() => fs.readFileSync(SERVER_LOG, "utf8").split("[email] to=").find((m) => m.startsWith(`${ownerEmail} `) && m.includes("Neck, Legs")));
  check(!!mail && mail.includes("+44 20 7946 0958"), "the owner's email has the answers");

  await browser.close();
  await sql.end();
  if (errors.length) {
    console.log(`\n${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nALL GOOD");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
