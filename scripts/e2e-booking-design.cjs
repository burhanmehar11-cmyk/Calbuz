/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end: booking page templates. Free sees Classic only; Pro picks a premium
 * template, a custom colour, font and layout and the live page follows; Team adds
 * Studio with the team section; after a downgrade the page falls back to Classic
 * and the saved design is kept.
 *   npm run test:e2e:booking-design
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/booking-design";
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
  const [user] = await sql`insert into users (email, name, tour_done_at) values (${`design.${stamp}@example.com`}, 'Dee Design', now()) returning id`;
  const slug = `e2e-design-${stamp}`;
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days)
    values ('free', ${user.id}, ${slug}, 'Dee Studio', 'UTC', 'GB', 'GBP', 0, 30, false, 30) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 0, 1440)`;
  await sql`insert into services (business_id, slug, name, kind, duration_minutes, price_minor, deposit_minor)
    values (${biz.id}, 'cut', 'Signature cut', 'one_on_one', 45, 4500, 0), (${biz.id}, 'colour', 'Colour refresh', 'one_on_one', 90, 9000, 0)`;
  await sql`insert into staff (business_id, name) values (${biz.id}, 'Mira Lane'), (${biz.id}, 'Tom Reyes')`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 1000 } });
  await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const o = await ctx.newPage();
  o.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  const guest = await browser.newPage({ ...devices["iPhone 13"] });
  guest.on("pageerror", (e) => errors.push("guest pageerror: " + e.message));
  const live = async () => {
    await guest.goto(`${BASE}/${slug}`);
    await guest.getByTestId("service-list").waitFor();
    return guest.locator("[data-template]").first();
  };

  /* ---------- Free: Classic only ---------- */
  await o.goto(BASE + "/app/settings/booking-page");
  await o.getByTestId("design-editor").waitFor();
  check(await seen(o.getByRole("link", { name: "Unlock templates with Pro" })), "Free is offered Pro to unlock templates");
  check((await o.getByRole("button", { name: "Save design" }).count()) === 0, "Free has nothing to save");
  await o.getByTestId("template-bold").click();
  check(await seen(o.getByTestId("template-locked")), "Free can preview a premium template, marked locked");
  check((await (await live()).getAttribute("data-template")) === "classic", "Free's live page is Classic");

  /* ---------- Pro: Bold with a custom colour, serif and list ---------- */
  await sql`update businesses set plan = 'starter' where id = ${biz.id}`;
  await o.goto(BASE + "/app/settings/booking-page");
  await o.getByTestId("template-bold").click();
  check((await o.getByTestId("template-locked").count()) === 0, "Pro can use Bold");
  await o.getByLabel("Colour code").fill("#FFE066");
  check(await seen(o.getByRole("alert").filter({ hasText: /hard to read/ })), "a colour too light for white text is flagged");
  check(await o.getByRole("button", { name: "Save design" }).isDisabled(), "and can't be saved");
  await o.getByLabel("Colour code").fill("#7A1F5C");
  await o.getByLabel("Welcome line").fill("Fresh cuts, calm chair");
  await o.locator("label").filter({ hasText: /^Fraunces$/ }).click();
  await o.locator("label").filter({ hasText: /^List$/ }).click();
  const preview = o.getByTestId("design-preview").locator("[data-template]");
  check((await preview.getAttribute("data-layout")) === "list" && (await preview.getAttribute("data-template")) === "bold", "the preview follows the choices");
  await o.getByTestId("template-studio").click();
  check(await seen(o.getByTestId("template-locked").filter({ hasText: /Team/ })), "Studio is marked as Team on Pro");
  await o.getByTestId("template-bold").click();
  // Picking a template resets options to its defaults; choose them again.
  await o.locator("label").filter({ hasText: /^Fraunces$/ }).click();
  await o.screenshot({ path: SHOTS + "/01-pro-editor.png", fullPage: true });
  await o.getByRole("button", { name: "Save design" }).click();
  check(await seen(o.getByRole("status").filter({ hasText: /Saved/ })), "Pro saves the design");
  check(await o.getByTestId("template-bold").locator("input").isChecked() && (await o.getByTestId("design-preview").locator("[data-template]").getAttribute("data-template")) === "bold", "the editor keeps its choices after saving");
  const [row] = await sql`select booking_design, brand_color, brand_headline from businesses where id = ${biz.id}`;
  check(row.booking_design.template === "bold" && row.booking_design.font === "serif" && row.brand_color === "#7A1F5C" && row.brand_headline === "Fresh cuts, calm chair", "the design is stored");

  let skin = await live();
  check((await skin.getAttribute("data-template")) === "bold" && (await skin.getAttribute("data-layout")) === "grid", "the live page uses Bold with tiles");
  check(await seen(guest.getByTestId("booking-cover")), "the live page shows the cover");
  check(/Fraunces|--font-serif|serif/.test((await skin.getAttribute("style")) || ""), "the live page uses the chosen font");
  check(/7A1F5C/i.test((await skin.getAttribute("style")) || ""), "the live page uses the custom colour");
  check(await seen(guest.getByText("Fresh cuts, calm chair")), "the welcome line shows");
  check((await guest.getByTestId("booking-team").count()) === 0, "Pro doesn't show the team section");
  await guest.screenshot({ path: SHOTS + "/02-live-bold.png", fullPage: true });
  await guest.getByTestId("service-list").locator("a").first().click();
  await guest.waitForURL(new RegExp(`/${slug}/(cut|colour)$`));
  check((await guest.locator("[data-template]").first().getAttribute("data-template")) === "bold", "the service page keeps the template");

  /* ---------- Midnight stays dark for a visitor in light mode ---------- */
  await sql`update businesses set booking_design = ${sql.json({ template: "midnight" })} where id = ${biz.id}`;
  const day = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
  await day.goto(`${BASE}/${slug}`);
  await day.getByTestId("service-list").waitFor();
  const corner = (await day.screenshot({ clip: { x: 4, y: 600, width: 2, height: 2 } })).toString("base64");
  const [r, g, b] = await day.evaluate(async (png) => {
    const img = new Image();
    img.src = `data:image/png;base64,${png}`;
    await img.decode();
    const c = document.createElement("canvas").getContext("2d");
    c.drawImage(img, 0, 0);
    return [...c.getImageData(0, 0, 1, 1).data];
  }, corner);
  check(r + g + b < 200, `the Midnight page is dark behind its white text (${r}, ${g}, ${b})`);
  await day.close();

  /* ---------- Team: Studio with the team ---------- */
  await sql`update businesses set plan = 'business' where id = ${biz.id}`;
  await o.goto(BASE + "/app/settings/booking-page");
  await o.getByTestId("template-studio").click();
  await o.getByRole("button", { name: "Save design" }).click();
  check(await seen(o.getByRole("status").filter({ hasText: /Saved/ })), "Team saves Studio");
  const wide = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await wide.goto(`${BASE}/${slug}`);
  check(await seen(wide.getByTestId("booking-team").getByText("Mira Lane")), "Studio introduces the team");
  check((await wide.locator("[data-template]").first().getAttribute("data-template")) === "studio", "the live page uses Studio");
  await wide.screenshot({ path: SHOTS + "/03-live-studio.png", fullPage: true });

  /* ---------- Downgrade: Classic, design kept ---------- */
  await sql`update businesses set plan = 'free', trial_ends_at = null where id = ${biz.id}`;
  skin = await live();
  check((await skin.getAttribute("data-template")) === "classic", "after a downgrade the page is Classic");
  check(!/--skin-accent:\s*#7A1F5C/i.test((await skin.getAttribute("style")) || ""), "and the custom colour stops");
  const [kept] = await sql`select booking_design from businesses where id = ${biz.id}`;
  check(kept.booking_design.template === "studio", "the saved design is kept for an upgrade");

  await browser.close();
  await sql.end();
  console.log(errors.length ? `\n${errors.length} FAILED` : "\nALL GOOD");
  process.exit(errors.length ? 1 : 0);
})().catch(async (e) => {
  console.error(e);
  await sql.end();
  process.exit(1);
});
