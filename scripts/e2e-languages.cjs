/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for booking pages and client emails in other languages, against a running server on a LOCAL database.
 * Emails are read from its log.
 *
 *   npm run build
 *   CRON_SECRET=e2e-cron npm start > /tmp/server.log 2>&1
 *   SERVER_LOG=/tmp/server.log CRON_SECRET=e2e-cron BASE_URL=http://localhost:3000 npm run test:e2e:languages
 *
 * Screenshots go to ./e2e-shots/languages (or $SHOTS_DIR/languages).
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;
const pickDay = require("./pick-day.cjs");

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SERVER_LOG = process.env.SERVER_LOG;
const SHOTS = `${process.env.SHOTS_DIR || "e2e-shots"}/languages`;
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!SERVER_LOG) {
  console.error("Set SERVER_LOG.");
  process.exit(1);
}
fs.mkdirSync(SHOTS, { recursive: true });

const sql = postgres(process.env.DATABASE_URL, { max: 2 });
const errors = [];
const check = (cond, msg) => {
  if (!cond) errors.push(msg);
  console.log(cond ? "ok:" : "FAIL:", msg);
};
async function until(fn, timeout = 15000) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 200));
  }
}
const seen = (l, timeout = 10000) => l.first().waitFor({ timeout }).then(() => true, () => false);
/** Every logged email to this address, oldest first. */
const mails = (to) =>
  fs
    .readFileSync(SERVER_LOG, "utf8")
    .split(/\[email(?:-from)?\] to=/)
    .slice(1)
    .filter((m) => m.startsWith(`${to} `))
    .map((m) => ({ subject: (m.match(/subject="([^"]*)"/) || [])[1], text: m.slice(0, 4000).replace(/[\u2066\u2068\u2069]/g, "") }));
const got = (to, start) => until(() => mails(to).find((m) => m.subject?.startsWith(start)));

const words = (part, lang) => (lang === "en" ? {} : JSON.parse(fs.readFileSync(`src/lib/i18n/${part}/${lang}.json`, "utf8")));
const PAGES = Object.fromEntries(["es", "ar", "de", "ur"].map((l) => [l, words("pages", l)]));
const EMAILS = Object.fromEntries(["es", "ar", "ur"].map((l) => [l, words("emails", l)]));
/** The sentence of a dictionary, with its {parts} filled in. A test that asks for one that isn't there is wrong. */
const say = (dict, key, vars = {}) => {
  if (typeof dict[key] !== "string") throw new Error(`No such sentence: ${key}`);
  return dict[key].replace(/\{(\w+)\}/g, (all, n) => vars[n] ?? all);
};
const p = (lang, key, vars) => say(PAGES[lang], key, vars);
const e = (lang, key, vars) => say(EMAILS[lang], key, vars);
/** What stands before the first {part}. */
const start = (text) => text.split("{")[0];

/** English sentences that are still on a page in another language. */
async function leftovers(page, lang) {
  const shown = await page.evaluate(() => {
    const out = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const el = walk.currentNode.parentElement;
      if (el && !el.closest("script,style,noscript,[data-testid=language]") && el.checkVisibility()) out.push(walk.currentNode.textContent.trim());
    }
    for (const el of document.querySelectorAll("[aria-label],[placeholder],[title]")) for (const a of ["aria-label", "placeholder", "title"]) if (el.getAttribute(a)) out.push(el.getAttribute(a).trim());
    return out;
  });
  const english = new Set(Object.entries(PAGES[lang]).flatMap(([k, v]) => (typeof v === "string" && v !== k ? [k.trim()] : [])));
  return [...new Set(shown.filter((s) => s.length > 2 && english.has(s)))];
}

(async () => {
  const stamp = Date.now().toString(36);
  const mail = (name) => `${name.toLowerCase()}.${stamp}@example.com`;
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const at = (d, hour) => new Date(`${d}T${String(hour).padStart(2, "0")}:00:00.000Z`);

  async function business(name, plan, more = {}) {
    const [user] = await sql`insert into users (email, name, tour_done_at) values (${mail(`owner-${name}`)}, 'Owner Words', now()) returning id`;
    const slug = `e2e-lang-${name}-${stamp}`;
    const row = {
      plan, owner_id: user.id, slug, name: "Casa Azul", timezone: "UTC", country: "GB", currency: "GBP", contact_mode: "email",
      min_notice_minutes: 0, slot_increment_minutes: 60, friday_break_enabled: false, booking_window_days: 45, ...more,
    };
    const [b] = await sql`insert into businesses ${sql(row)} returning id`;
    for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${b.id}, ${d}, 540, 1020)`;
    const service = async (path, title, over = {}) => {
      const [s] = await sql`insert into services ${sql({ business_id: b.id, slug: path, name: title, kind: "one_on_one", capacity: 1, duration_minutes: 60, price_minor: 5000, deposit_minor: 0, ...over })} returning id`;
      return s.id;
    };
    const last = async () => (await sql`select * from bookings where business_id = ${b.id} order by created_at desc limit 1`)[0];
    const stored = async () => (await sql`select page_languages from businesses where id = ${b.id}`)[0].page_languages;
    return { id: b.id, slug, owner: user.id, service, last, stored };
  }

  const browser = await chromium.launch();
  const watch = (page, who) => {
    page.setDefaultTimeout(12000);
    page.on("pageerror", (x) => errors.push(`${who} pageerror: ${x.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
    return page;
  };
  const visitor = async (who, locale, options = { ...devices["iPhone 13"] }) => watch(await (await browser.newContext({ timezoneId: "UTC", ...options, locale })).newPage(), who);
  async function signedIn(userId) {
    const secret = crypto.randomBytes(32).toString("base64url");
    await sql`insert into sessions (id, user_id, expires_at, auth_method) values (${crypto.createHash("sha256").update(secret).digest("hex")}, ${userId}, now() + interval '1 day', 'password')`;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "UTC" });
    await ctx.addCookies([{ name: "calbuz_session", value: secret, url: BASE, httpOnly: true, sameSite: "Lax" }]);
    return watch(await ctx.newPage(), "owner");
  }
  const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  /** The language and direction of the page's own part. */
  const skin = async (page) => {
    const el = page.locator("[data-skin-page]").first();
    await el.waitFor();
    return `${await el.getAttribute("lang")} ${await el.getAttribute("dir")}`;
  };
  const clean = async (page, lang, where) => {
    const left = await leftovers(page, lang);
    check(left.length === 0, `${where}: nothing left in English${left.length ? ` (${left.join(" | ")})` : ""}`);
  };
  const narrow = async (page, where) => check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${where}: fits the phone's width`);

  // --- The owner's setting ---
  const pro = await business("pro", "starter");
  await pro.service("corte", "Corte");
  await pro.service("clase", "Clase", { waitlist: true });
  const owner = await signedIn(pro.owner);
  const plain = await visitor("english", "es-ES");
  await plain.goto(`${BASE}/${pro.slug}`);
  await plain.getByText("Corte").first().waitFor();
  check((await skin(plain)) === "en ltr" && !(await plain.getByTestId("language").count()), "Without a choice by the owner, the page is in English without a language menu");

  await owner.goto(`${BASE}/app/settings/languages`);
  await owner.locator("#main").waitFor();
  check((await owner.locator("#main").inputValue()) === "en", "The owner's page starts with English");
  await owner.locator("#main").selectOption("es");
  await owner.locator('input[name="more"][value="ar"]').check();
  await owner.locator('input[name="more"][value="en"]').check();
  await owner.getByRole("button", { name: "Save", exact: true }).click();
  await owner.getByText("Saved. Your booking page uses this from now on.").waitFor();
  check(JSON.stringify(await pro.stored()) === '["es","en","ar"]', "Spanish is the main language, with English and Arabic");
  const links = owner.getByTestId("language-links").locator("li");
  await links.first().waitFor();
  check((await links.count()) === 3 && (await links.nth(2).innerText()).includes(`/${pro.slug}?lang=ar`), "There's a link for each language");
  await shot(owner, "owner");
  await owner.reload();
  await owner.locator("#main").waitFor();
  check((await owner.locator("#main").inputValue()) === "es" && (await owner.locator('input[value="ar"]').isChecked()) && !(await owner.locator('input[value="fr"]').isChecked()), "It's still so after a reload");

  // --- Which language a visitor gets ---
  const es = await visitor("spanish", "es-MX");
  await es.goto(`${BASE}/${pro.slug}`);
  await es.getByText(p("es", "Pick a service")).first().waitFor();
  check((await skin(es)) === "es ltr", "A Spanish browser gets the page in Spanish");
  check(await until(() => es.evaluate(() => document.documentElement.lang === "es"), 5000), "The whole document says it's in Spanish");
  check((await es.title()).length > 0 && !/Book/.test(await es.title()), "Its title is in Spanish too");
  await clean(es, "es", "Business page in Spanish");
  await narrow(es, "Business page in Spanish");
  await shot(es, "es-business");
  const nl = await visitor("dutch", "nl-NL");
  await nl.goto(`${BASE}/${pro.slug}`);
  check((await skin(nl)) === "es ltr", "Someone whose language isn't offered gets the main one");
  const enBrowser = await visitor("english-browser", "en-GB");
  await enBrowser.goto(`${BASE}/${pro.slug}`);
  check((await skin(enBrowser)) === "en ltr", "An English browser gets English, which is offered");

  // --- Changing it, and booking in Arabic ---
  await nl.getByTestId("language").selectOption("ar");
  await nl.getByText(p("ar", "Pick a service")).first().waitFor();
  check((await skin(nl)) === "ar rtl", "The menu changes the page to Arabic, right to left");
  await narrow(nl, "Business page in Arabic");
  await clean(nl, "ar", "Business page in Arabic");
  await shot(nl, "ar-business");
  await nl.goto(`${BASE}/${pro.slug}/corte`);
  await nl.locator('button[role="option"]').first().waitFor();
  check((await skin(nl)) === "ar rtl", "The choice is kept on the next page");
  await clean(nl, "ar", "Calendar in Arabic");
  await narrow(nl, "Calendar in Arabic");
  await shot(nl, "ar-calendar");
  await nl.goto(`${BASE}/${pro.slug}/corte?start=${at(day(3), 10).toISOString()}`);
  await nl.locator("#name").fill("Layla");
  await nl.locator("#email").fill(mail("layla"));
  await clean(nl, "ar", "Booking form in Arabic");
  await shot(nl, "ar-form");
  await nl.getByRole("button", { name: p("ar", "Confirm booking") }).click();
  await nl.waitForURL("**/b/**", { timeout: 20000 });
  await nl.locator("dl").first().waitFor();
  check((await skin(nl)) === "ar rtl", "The client's own page is in Arabic");
  await clean(nl, "ar", "Booking in Arabic");
  await narrow(nl, "Booking in Arabic");
  await shot(nl, "ar-booking");
  const booking = await pro.last();
  check(booking.language === "ar", "The booking remembers Arabic");
  const confirmed = await got(mail("layla"), start(e("ar", "Confirmed: {service} on {date}")));
  check(confirmed && confirmed.text.includes(e("ar", "You're booked with {name}", { name: "Casa Azul" })), "The confirmation is in Arabic");
  check(!!(await got(mail("owner-pro"), "Booked: ")), "The owner's own email stays in English");

  // A browser that never chose opens the private link in the booking's language.
  const other = await visitor("other-device", "nl-NL");
  await other.goto(nl.url().split("?")[0]);
  await other.locator("dl").first().waitFor();
  check((await skin(other)) === "ar rtl", "The private link opens in the booking's language on another device");
  await other.getByTestId("reschedule").click();
  await other.waitForURL("**/reschedule");
  await pickDay(other, 1).catch(() => {});
  const times = other.locator("button:not([disabled])").filter({ hasText: /^\W?\d{1,2}:\d{2}/ });
  if (!(await seen(times, 3000))) await other.locator('button[role="option"]:enabled').nth(1).click();
  await times.first().click();
  await other.getByRole("button", { name: p("ar", "Continue") }).click();
  await clean(other, "ar", "Moving a booking in Arabic");
  await other.getByRole("button", { name: p("ar", "Confirm new time") }).click();
  await other.waitForURL("**/b/*?moved=1");
  check(!!(await got(mail("layla"), start(e("ar", "Moved: {service} on {date}")))), "The email about the new time is in Arabic");
  await other.getByTestId("cancel-booking").click().catch(() => other.getByRole("button", { name: p("ar", "Cancel booking") }).click());
  await other.getByRole("button", { name: p("ar", "Yes, cancel") }).click();
  check(!!(await got(mail("layla"), start(e("ar", "Cancelled: {service} on {date}")))), "So is the one about the cancelled booking");

  // --- A link that chooses, and what the server answers ---
  await es.goto(`${BASE}/${pro.slug}?lang=ar`);
  await es.getByText(p("ar", "Pick a service")).first().waitFor();
  check((await skin(es)) === "ar rtl", "?lang=ar opens the page in Arabic");
  await es.goto(`${BASE}/${pro.slug}/corte?lang=es&start=${at(day(4), 11).toISOString()}`);
  await es.locator("#name").fill("Lucía");
  await es.locator("#email").fill(mail("lucia"));
  await clean(es, "es", "Booking form in Spanish");
  const [filler] = await sql`insert into clients (business_id, name, email) values (${pro.id}, 'Filler', ${mail("filler")}) returning id`;
  const taken = async (slug, d, hour) => sql`
    insert into bookings (business_id, service_id, client_id, code, manage_token, start_at, end_at, status, source, confirmation_email_at, owner_notified_at)
    values (${pro.id}, (select id from services where business_id = ${pro.id} and slug = ${slug}), ${filler.id}, (select coalesce(max(code), 1000) + 1 from bookings where business_id = ${pro.id}),
      ${crypto.randomBytes(18).toString("base64url")}, ${at(d, hour)}, ${at(d, hour + 1)}, 'confirmed', 'phone', now(), now())`;
  await taken("corte", day(4), 11);
  await es.getByRole("button", { name: p("es", "Confirm booking") }).click();
  check(await seen(es.getByText(p("es", "Someone just took that time. Please choose another."))), "What the server answers is in Spanish");
  await shot(es, "es-taken");

  // --- Waiting list in Spanish ---
  for (let h = 9; h < 17; h++) await taken("clase", day(5), h);
  await es.goto(`${BASE}/${pro.slug}/clase`);
  await es.getByRole("button", { name: p("es", "Nothing suits you? Join the waiting list") }).first().click();
  await es.getByTestId("waitlist-form").waitFor();
  await clean(es, "es", "Waiting list form in Spanish");
  await es.locator('[data-testid="waitlist-form"] input[type="date"]').first().fill(day(5));
  await es.locator('[data-testid="waitlist-form"] input[type="date"]').nth(1).fill(day(5));
  await es.locator("#wait-name").fill("Lucía");
  await es.locator("#wait-email").fill(mail("lucia"));
  await es.locator('[data-testid="waitlist-form"] button[type="submit"]').click();
  check(await seen(es.getByRole("heading", { name: p("es", "You’re on the waiting list") })), "Joining the waiting list works in Spanish");
  const wait = await got(mail("lucia"), start(e("es", "You're on the waiting list: {service}")));
  check(!!wait, "Its email is in Spanish");
  const waitLink = (wait?.text.match(/https?:\/\/\S+/g) || []).find((u) => u.includes("/w/"));
  if (waitLink) {
    await nl.goto(waitLink.replace(/^https?:\/\/[^/]+/, BASE));
    await nl.locator("[data-skin-page]").waitFor();
    check((await skin(nl)) === "ar rtl", "Someone's own choice goes before the language of the request");
  }

  // --- The other pages, in Urdu ---
  const full = await business("full", "business", {
    page_languages: sql.json(["ur"]),
    tax: sql.json({ included: true, lines: [{ name: "VAT", rate: 20000 }] }),
    gift_cards: sql.json({ selling: true, amounts: [2000, 5000], other: true, months: 12, note: null }),
    reviews: sql.json({ checkFirst: false, ask: true, link: "https://example.com/review" }),
    invoicing: sql.json({ name: "Casa Azul Ltd", details: "1 High Street", taxNumber: "GB123", taxTitle: true, days: 14, note: null, clients: true, autoSince: null }),
  });
  const wash = await full.service("wash", "Wash", { allow_recurring: true, deposit_minor: 1000 });
  await full.service("pack", "Pack", { kind: "package", sessions_count: 3 });
  await sql`insert into payment_methods (business_id, kind, label, value) values (${full.id}, 'link', 'Card', 'https://example.com/pay')`;
  const [ann] = await sql`insert into clients (business_id, name, email) values (${full.id}, 'Ann Baker', ${mail("ann")}) returning id`;
  const past = crypto.randomBytes(18).toString("base64url");
  await sql`insert into bookings (business_id, service_id, client_id, code, manage_token, start_at, end_at, status, source, total_minor, amount_paid_minor, payment_status, confirmation_email_at, owner_notified_at)
    values (${full.id}, ${wash}, ${ann.id}, 1001, ${past}, ${at(day(-2), 10)}, ${at(day(-2), 11)}, 'confirmed', 'online', 5000, 5000, 'paid', now(), now())`;
  const ur = await visitor("urdu", "en-GB");
  const look = async (path, ready, name) => {
    await ur.goto(path.startsWith("http") ? path : `${BASE}${path}`);
    await ready().first().waitFor();
    check((await skin(ur)) === "ur rtl", `${name}: in Urdu`);
    await clean(ur, "ur", name);
    await narrow(ur, name);
    await shot(ur, `ur-${name.toLowerCase().replace(/\W+/g, "-")}`);
  };
  await look(`/${full.slug}`, () => ur.getByText(p("ur", "Pick a service")), "All services");
  await look(`/${full.slug}/pack`, () => ur.locator('button[role="option"]'), "A package");
  await look(`/${full.slug}/wash?start=${at(day(6), 10).toISOString()}`, () => ur.locator("#name"), "Form with tax and deposit");
  await ur.locator("select[name=count]").selectOption("2");
  await clean(ur, "ur", "Two weekly visits");
  await ur.locator("#name").fill("Bilal");
  await ur.locator("#email").fill(mail("bilal"));
  await ur.getByRole("button", { name: p("ur", "Confirm booking") }).click();
  await ur.waitForURL("**/b/**", { timeout: 20000 });
  await ur.locator("#claim-ref").waitFor();
  await clean(ur, "ur", "Weekly booking with a deposit to pay");
  await shot(ur, "ur-weekly-booking");
  check(!!(await got(mail("bilal"), start(e("ur", "Confirmed: {service} on {date}")).trim())), "Its confirmation is in Urdu");
  await look(`/b/${past}`, () => ur.getByTestId("review-form"), "A past visit");
  await ur.getByTestId("review-form").locator("label").nth(4).click();
  await ur.getByTestId("review-form").locator('button[type="submit"]').click();
  check(await seen(ur.getByTestId("own-review")), "A review can be left in Urdu");
  await clean(ur, "ur", "After a review");
  const card = ur.getByTestId("invoice-card");
  await card.locator("summary").first().click();
  await card.locator('button[type="submit"]').first().click();
  await card.getByRole("link").first().waitFor();
  await clean(ur, "ur", "With an invoice");
  await look(await card.getByRole("link").first().getAttribute("href"), () => ur.getByText("Casa Azul Ltd"), "The invoice");
  await look(`/${full.slug}/buy/gift-card`, () => ur.getByTestId("gift-order"), "Buying a gift card");
  await ur.locator("#buyerName").fill("Omar");
  await ur.locator("#buyerEmail").fill(mail("omar"));
  await ur.getByTestId("gift-order").locator('button[type="submit"]').click();
  await ur.waitForURL("**/g/**", { timeout: 20000 });
  await ur.getByText("GIFT-1001").first().waitFor();
  await clean(ur, "ur", "The gift card order");
  await shot(ur, "ur-gift-order");
  check(!!(await until(() => mails(mail("omar"))[0])) && !/gift card/i.test(mails(mail("omar"))[0].subject), "Its email is in Urdu");
  check((await sql`select language from gift_cards where business_id = ${full.id}`)[0].language === "ur", "The gift card remembers Urdu");

  // --- After a downgrade ---
  await sql`update businesses set plan = 'free' where id = ${pro.id}`;
  const later = await visitor("after-downgrade", "ar");
  await later.goto(`${BASE}/${pro.slug}`);
  await later.getByText(p("es", "Pick a service")).first().waitFor();
  check((await skin(later)) === "es ltr" && !(await later.getByTestId("language").count()), "On Free the page keeps its main language, without a menu");
  await owner.goto(`${BASE}/app/settings/languages`);
  await owner.getByText("With Pro you can offer several languages").waitFor();
  await owner.locator("#main").selectOption("de");
  await owner.getByRole("button", { name: "Save", exact: true }).click();
  await owner.getByText("Saved. Your booking page uses this from now on.").waitFor();
  check(JSON.stringify(await pro.stored()) === '["de","en","ar"]', "Free can change the main language, and the others wait for Pro");
  await shot(owner, "owner-free");
  await later.reload();
  await later.getByText(p("de", "Pick a service")).first().waitFor();
  check((await skin(later)) === "de ltr", "The page is in German now");
  await clean(later, "de", "Business page in German");

  await browser.close();
  await sql.end();
  if (errors.length) {
    console.error(`\n${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nAll language checks passed.");
})().catch(async (x) => {
  console.error(x);
  if (errors.length) console.error(errors.join("\n"));
  process.exit(1);
});
