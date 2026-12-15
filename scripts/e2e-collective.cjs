/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for collective meetings (Team): a service hosted by several
 * people together only offers times when all of them are free, and the booking
 * blocks every host. Runs against a server on a LOCAL database:
 *
 *   BASE_URL=http://localhost:3000 npm run test:e2e:collective
 */
require("dotenv/config");
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/collective";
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


(async () => {
  const stamp = Date.now().toString(36);
  const [user] = await sql`insert into users (email, name) values (${`owner.panel.${stamp}@example.com`}, 'Owner Panel') returning id`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;
  const slug = `e2e-panel-${stamp}`;
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days)
    values ('business', ${user.id}, ${slug}, 'Panel Studio', 'UTC', 'GB', 'GBP', 'email', 0, 60, false, 30) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 540, 1020)`;
  const people = {};
  for (const [i, n] of ["Ana", "Ben", "Cy"].entries()) {
    [people[n]] = await sql`insert into staff (business_id, name, sort_order) values (${biz.id}, ${n}, ${i}) returning id`;
  }
  const [panel] = await sql`insert into services (business_id, slug, name, kind, duration_minutes) values (${biz.id}, 'panel', 'Panel interview', 'one_on_one', 60) returning id`;
  const [visit] = await sql`insert into services (business_id, slug, name, kind, duration_minutes) values (${biz.id}, 'visit', 'Visit', 'one_on_one', 60) returning id`;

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

  /* ---------- Owner makes the panel collective, with Ana and Ben ---------- */
  await o.goto(`${BASE}/app/services/${panel.id}`);
  const pick = async (names) => {
    for (const n of ["Ana", "Ben", "Cy"]) await o.locator(`input[name=staffIds][value="${people[n].id}"]`).evaluate((el, on) => (el.checked = on), names.includes(n));
    await o.getByRole("checkbox", { name: /Everyone selected hosts together/ }).check();
    await o.getByRole("button", { name: "Save changes" }).click();
  };
  await pick(["Ana"]);
  check(await seen(o.getByText("Choose at least two people to host together.")), "one host isn't a collective");
  await pick(["Ana", "Ben"]);
  const saved = await until(async () => {
    const [s] = await sql`select collective from services where id = ${panel.id}`;
    const hosts = await sql`select staff_id from service_staff where service_id = ${panel.id}`;
    return s.collective && hosts.length === 2 ? hosts.map((h) => h.staff_id).sort() : null;
  });
  check(JSON.stringify(saved) === JSON.stringify([people.Ana.id, people.Ben.id].sort()), "collective saved with Ana and Ben");

  /* ---------- Only times both are free ---------- */
  const day = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const at = (h) => new Date(`${day}T${String(h).padStart(2, "0")}:00:00.000Z`);
  let code = 8000;
  const [cl] = await sql`insert into clients (business_id, name, email) values (${biz.id}, 'Other', ${`other.${stamp}@example.com`}) returning id`;
  const busy = async (who, h) =>
    sql`insert into bookings (business_id, service_id, client_id, staff_id, code, manage_token, start_at, end_at, status, source, confirmation_email_at, owner_notified_at)
        values (${biz.id}, ${visit.id}, ${cl.id}, ${who}, ${code++}, ${crypto.randomBytes(16).toString("base64url")}, ${at(h)}, ${at(h + 1)}, 'confirmed', 'phone', now(), now())`;
  await busy(people.Ana.id, 9);
  await busy(people.Ben.id, 10);
  await busy(people.Cy.id, 11); // Cy isn't on the panel
  const slots = async (s, staff) =>
    (await (await fetch(`${BASE}/api/availability?${new URLSearchParams({ b: slug, s, from: day, days: "1", ...(staff ? { staff } : {}) })}`)).json()).days[0].slots.map((x) => new Date(x.start).getUTCHours());
  const panelHours = await slots("panel");
  check(!panelHours.includes(9) && !panelHours.includes(10) && panelHours.includes(11) && panelHours[0] === 11, "panel skips 9:00 (Ana busy) and 10:00 (Ben busy), opens at 11:00");
  check(JSON.stringify(await slots("panel", people.Ben.id)) === JSON.stringify(panelHours), "picking a person doesn't change a collective's times");

  /* ---------- Client books: no one to pick, both host ---------- */
  const c = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: "UTC" });
  watch(c, "client");
  await c.goto(`${BASE}/${slug}/panel`);
  check(await seen(c.getByTestId("collective-hosts").getByText("With Ana and Ben")), "booking page says who hosts");
  check(!(await c.getByText("Anyone available").count()), "no staff picker");
  // Open the day with 11:00 chosen (a shared time link).
  await c.goto(`${BASE}/${slug}/panel?start=${encodeURIComponent(at(11).toISOString())}`);
  const eleven = c.locator("button:not([disabled])", { hasText: /^11:00/ }).first();
  if (await seen(eleven, 4000)) await eleven.click();
  const go = c.getByRole("button", { name: "Continue" });
  if (await seen(go, 4000)) await go.click();
  await c.getByLabel("Your name").fill("Pat Panel");
  await c.locator("#email").fill(`pat.${stamp}@example.com`);
  await c.getByRole("button", { name: "Confirm booking" }).click();
  await c.waitForURL("**/b/**", { timeout: 15000 });
  check(await seen(c.getByText("With", { exact: true })) && (await seen(c.getByText("Ana and Ben"))), "confirmation lists both hosts");
  await c.screenshot({ path: `${SHOTS}/01-confirmation.png`, fullPage: true });
  const manage = new URL(c.url()).pathname.split("/")[2];
  const [b] = await sql`select id, staff_id, start_at from bookings where manage_token = ${manage}`;
  const coHosts = await sql`select staff_id from booking_hosts where booking_id = ${b.id}`;
  check(b.staff_id === people.Ana.id && coHosts.length === 1 && coHosts[0].staff_id === people.Ben.id && b.start_at.getUTCHours() === 11, "booked at 11:00, Ana leads and Ben co-hosts");

  /* ---------- Every host is now busy then ---------- */
  check(!(await slots("visit", people.Ben.id)).includes(11), "Ben can't be booked for anything else at 11:00");
  check(!(await slots("visit", people.Ana.id)).includes(11), "nor can Ana");
  check((await slots("visit", people.Cy.id)).includes(12), "Cy is unaffected");
  check(!(await slots("panel")).includes(11), "the panel time is taken");

  /* ---------- The owner sees both names ---------- */
  await o.goto(`${BASE}/app?date=${day}`);
  check(await seen(o.getByText(/Ana, Ben/)), "owner's day view shows both hosts");

  /* ---------- Moving keeps both hosts ---------- */
  await c.goto(`${BASE}/b/${manage}/reschedule`);
  check(!(await c.getByText("Anyone available").count()), "no staff picker when moving either");
  // Any afternoon time, whether the browser shows 12- or 24-hour times.
  await c.locator("button:not([disabled]):visible", { hasText: /^(1[2-9]|2[0-3]):\d{2}$|PM$/ }).first().click();
  await c.getByRole("button", { name: "Continue" }).click();
  await c.getByRole("button", { name: "Confirm new time" }).click();
  const moved = await until(async () => {
    const [r] = await sql`select staff_id, start_at, reschedule_count from bookings where id = ${b.id}`;
    return r.reschedule_count === 1 ? r : null;
  });
  const movedHosts = await sql`select staff_id from booking_hosts where booking_id = ${b.id}`;
  check(!!moved && moved.start_at.getUTCHours() >= 12 && moved.staff_id === people.Ana.id && movedHosts.length === 1 && movedHosts[0].staff_id === people.Ben.id, "moved, still with Ana and Ben");
  check((await slots("visit", people.Ben.id)).includes(11), "Ben is free at 11:00 again");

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
