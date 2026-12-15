/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end: routing forms. A Team business makes a form, edits its questions
 * and routes, and visitors are sent to the right service and teammate with their
 * name and email filled in, to a message, or refused when answers are missing.
 * On Free the form stops answering.
 *   npm run test:e2e:routing
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/routing";
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const errors = [];
const check = (cond, msg) => { if (!cond) { errors.push(msg); console.log("FAIL:", msg); } else console.log("ok:", msg); };
const seen = (loc, timeout = 8000) => loc.first().waitFor({ timeout }).then(() => true, () => false);

(async () => {
  const stamp = Date.now().toString(36);
  const [user] = await sql`insert into users (email, name, tour_done_at) values (${`route.${stamp}@example.com`}, 'Rae Router', now()) returning id`;
  const slug = `e2e-route-${stamp}`;
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days)
    values ('business', ${user.id}, ${slug}, 'Rae Consulting', 'UTC', 'GB', 'GBP', 'email', 0, 30, false, 30) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 0, 1440)`;
  const [intro] = await sql`insert into services (business_id, slug, name, kind, duration_minutes, sort_order) values (${biz.id}, 'intro', 'Intro call', 'one_on_one', 15, 0) returning id`;
  const [deep] = await sql`insert into services (business_id, slug, name, kind, duration_minutes, sort_order) values (${biz.id}, 'deep', 'Deep dive', 'one_on_one', 60, 1) returning id`;
  const [ana] = await sql`insert into staff (business_id, name, sort_order) values (${biz.id}, 'Ana Ruiz', 0) returning id`;
  const [tom] = await sql`insert into staff (business_id, name, sort_order) values (${biz.id}, 'Tom Reyes', 1) returning id`;
    const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const o = await ctx.newPage();
  o.on("pageerror", (e) => errors.push("pageerror: " + e.message));

  /* ---------- Owner makes a form ---------- */
  await o.goto(BASE + "/app/routing");
  await o.getByLabel("Title").fill("Find your session");
  await o.getByRole("button", { name: "Create form" }).click();
  await o.waitForURL(/\/app\/routing\/[0-9a-f-]{36}$/);
  const [form] = await sql`select * from routing_forms where business_id = ${biz.id}`;
  check(form && form.slug === "find-your-session" && form.questions.length === 3 && form.rules.length === 2, "a starter form with name, email and one route per service");

  // Deep dive goes to Tom; a new question routes students to a message.
  await o.getByLabel("Route 2: with").selectOption({ label: "with Tom Reyes" });
  await o.getByRole("button", { name: "Add question" }).click();
  await o.getByLabel("Question 4", { exact: true }).fill("Your school or company");
  await o.getByLabel("Question 4 type").selectOption("text");
  await o.getByRole("button", { name: "Add route" }).click();
  await o.getByLabel("Route 3 question").selectOption({ label: "Your school or company" });
  await o.getByLabel("Route 3 match").selectOption("contains");
  await o.getByLabel("Route 3 answer").fill("university");
  await o.getByLabel("Route 3: send to").selectOption("url");
  await o.getByLabel("Route 3: website address").fill("http://example.com/students");
  await o.getByRole("button", { name: "Save form" }).click();
  check(await seen(o.getByText("Website routes need a full https:// address.")), "plain http addresses are refused");
  // Move the student route first so it wins over the service choice, and make it a message.
  await o.getByLabel("Route 3: send to").selectOption("message");
  await o.getByLabel("Route 3: message").fill("Students get free help: email us your question.");
  await o.getByRole("button", { name: "Save form" }).click();
  check(await seen(o.getByRole("status").filter({ hasText: "Saved." })), "the form saves");
  check((await o.getByLabel("Question 4 type").inputValue()) === "text" && (await o.getByLabel("Route 2: with").inputValue()) === tom.id && (await o.getByLabel("Route 3: send to").inputValue()) === "message", "the editor keeps its values after saving");
  const [saved] = await sql`select rules, questions from routing_forms where id = ${form.id}`;
  check(saved.rules[1].to.staffId === tom.id && saved.rules[2].to.kind === "message" && saved.questions[3].required === true, "routes and questions are stored");
  await o.screenshot({ path: SHOTS + "/01-editor.png", fullPage: true });

  /* ---------- Visitors ---------- */
  const v = await browser.newPage({ ...devices["iPhone 13"] });
  v.on("pageerror", (e) => errors.push("visitor pageerror: " + e.message));
  await v.goto(`${BASE}/${slug}/r/find-your-session`);
  await v.getByLabel("Your name").fill("Lee Visitor");
  await v.getByLabel("Your email").fill(`lee.${stamp}@example.com`);
  await v.getByText("Deep dive", { exact: true }).click();
  await v.getByLabel("Your school or company").fill("Acme Ltd");
  await v.screenshot({ path: SHOTS + "/02-form.png", fullPage: true });
  await v.getByRole("button", { name: "Continue" }).click();
  await v.waitForURL(new RegExp(`/${slug}/deep\\?`));
  const url = new URL(v.url());
  check(url.searchParams.get("staff") === tom.id, "Deep dive goes to Tom");
  check(await v.getByRole("button", { name: "Tom Reyes" }).getAttribute("aria-pressed") === "true", "Tom is preselected");
  await v.locator("button:not([disabled]):visible", { hasText: /^\d{1,2}:\d{2}/ }).first().click();
  await v.getByRole("button", { name: "Continue" }).click();
  check((await v.locator("#name").inputValue()) === "Lee Visitor" && (await v.locator("#email").inputValue()) === `lee.${stamp}@example.com`, "name and email are filled in");
  await v.screenshot({ path: SHOTS + "/03-booking.png", fullPage: true });

  const s2 = await browser.newPage({ ...devices["iPhone 13"] });
  await s2.goto(`${BASE}/${slug}/r/find-your-session`);
  await s2.getByLabel("Your name").fill("Sam Student");
  await s2.getByLabel("Your email").fill(`sam.${stamp}@example.com`);
  await s2.getByText("Intro call", { exact: true }).click();
  await s2.getByLabel("Your school or company").fill("Leeds University");
  await s2.getByRole("button", { name: "Continue" }).click();
  // Route 1 (Intro call) matches before the student route.
  await s2.waitForURL(new RegExp(`/${slug}/intro\\?`));
  check(!new URL(s2.url()).searchParams.get("staff"), "Intro call goes to anyone available");

  // A visitor who skips the service question is caught by the browser; the server checks too.
  const s3 = await browser.newPage();
  await s3.goto(`${BASE}/${slug}/r/find-your-session`);
  await s3.getByLabel("Your name").fill("No Choice");
  await s3.getByLabel("Your email").fill("nochoice@example.com");
  await s3.getByLabel("Your school or company").fill("Old University");
  await s3.locator("input[name=q_need]").first().evaluate((el) => el.form.querySelectorAll("[required]").forEach((x) => x.removeAttribute("required")));
  await s3.getByRole("button", { name: "Continue" }).click();
  check(await seen(s3.getByText("Please answer “What can we help you with?”.")), "a missing answer is refused");
  // Make the service question optional; then the student route answers with a message.
  await sql`update routing_forms set questions = jsonb_set(questions, '{2,required}', 'false') where id = ${form.id}`;
  await s3.reload();
  await s3.getByLabel("Your name").fill("No Choice");
  await s3.getByLabel("Your email").fill("nochoice@example.com");
  await s3.getByLabel("Your school or company").fill("Old University");
  await s3.getByRole("button", { name: "Continue" }).click();
  check(await seen(s3.getByTestId("routing-message").getByText("Students get free help")), "the student route shows its message");

  await o.reload();
  const rows = o.getByTestId("routing-responses").locator("tbody tr");
  check((await rows.count()) === 3, "three responses are listed");
  check(await seen(o.getByTestId("routing-responses").getByText("Deep dive with Tom Reyes")), "responses say where people went");

  /* ---------- Free: forms stop ---------- */
  await sql`update businesses set plan = 'free', trial_ends_at = null where id = ${biz.id}`;
  await v.goto(`${BASE}/${slug}/r/find-your-session`);
  await v.getByText("This page could not be found.").waitFor({ timeout: 8000 }).catch(() => {});
  check(/could not be found/.test(await v.locator("body").innerText()) && (await v.getByTestId("routing-form").count()) === 0, "on Free the form isn't served");
  await o.goto(BASE + "/app/routing");
  check(await seen(o.getByText("Available on Pro and Team.")), "on Free the owner sees the plan lock");

  await browser.close();
  await sql.end();
  console.log(errors.length ? `\n${errors.length} FAILED` : "\nALL GOOD");
  process.exit(errors.length ? 1 : 0);
})().catch(async (e) => {
  console.error(e);
  await sql.end();
  process.exit(1);
});
