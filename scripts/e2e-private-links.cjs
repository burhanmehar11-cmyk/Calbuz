/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end: clients' private links and details stay private. A business's Google tag and Meta Pixel (Pro) and
 * CalBuz's Clarity read the page's address by themselves, also when the app moves to another page without loading a
 * new document. This stands in for all three with scripts that do the same, walks through the pages clients and
 * owners see, and checks that no booking, one-time, member or poll link, and no name, email, phone number or note,
 * is sent to them.
 *
 *   NEXT_PUBLIC_CLARITY_ID=e2e npm run build && npm start
 *   BASE_URL=http://localhost:3000 npm run test:e2e:private-links
 *
 * Without that ID a local build has no Clarity, and its part is skipped. To use Clarity's real script there, set
 * CLARITY_JS to the build/clarity.min.js of the clarity-js package.
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const openMenu = require("./open-menu.cjs");
const pickDay = require("./pick-day.cjs");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const CLARITY_JS = process.env.CLARITY_JS;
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
async function until(fn, timeout = 8000, every = 100) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}
/** Long enough for a tag to send what it saw. */
const settle = () => sleep(CLARITY_JS ? 2000 : 600);

/* ---------- Stand-ins: they send what the real scripts are documented to send ---------- */
const COMMON = `
  const hit = (url, q) => fetch(url + "?" + new URLSearchParams(q), { mode: "no-cors", keepalive: true }).catch(() => {});
  // Calls back whenever the address changes without a new document.
  const onAddress = (fn) => {
    for (const m of ["pushState", "replaceState"]) {
      const real = history[m];
      history[m] = function () { const was = location.href; const r = real.apply(this, arguments); if (location.href !== was) fn(m); return r; };
    }
    addEventListener("popstate", () => fn("popstate"));
  };`;
const GOOGLE = `(() => {${COMMON}
  const send = (en, p) => hit("https://www.google-analytics.com/g/collect", { en, dl: location.href, dr: document.referrer, dt: document.title, ep: JSON.stringify(p || {}) });
  const run = (a) => {
    if (a[0] === "config") send("page_view");
    if (a[0] === "event") { const { event_callback, ...p } = a[2] || {}; send(a[1], p); if (event_callback) setTimeout(event_callback, 30); }
  };
  const q = (window.dataLayer = window.dataLayer || []);
  const push = q.push;
  q.push = function (...a) { const r = push.apply(q, a); a.forEach(run); return r; };
  [...q].forEach(run);
  // Enhanced measurement, on by default.
  onAddress(() => send("page_view", { from: "history" }));
})();`;
const META = `(() => {${COMMON}
  const f = window.fbq;
  if (!f) return;
  let id, auto = true;
  const send = (ev, cd) => hit("https://www.facebook.com/tr/", { id, ev, dl: location.href, rl: document.referrer, cd: JSON.stringify(cd || {}) });
  f.callMethod = (...a) => {
    if (a[0] === "set" && a[1] === "autoConfig") auto = !(a[2] === false || a[2] === "false");
    if (a[0] === "init") id = a[1];
    if (a[0] === "track") send(a[1], a[2]);
  };
  (f.queue || []).splice(0).forEach((a) => f.callMethod(...a));
  onAddress(() => { if (!f.disablePushState) send("PageView", { from: "history" }); });
  // Automatic configuration, on by default: a click on a button sends its form's fields.
  addEventListener("click", (e) => {
    const b = auto && e.target.closest && e.target.closest("button");
    if (b) send("SubscribedButtonClick", { button: b.innerText, fields: b.form ? Object.fromEntries([...new FormData(b.form)].map(([k, v]) => [k, String(v)])) : {} });
  }, true);
})();`;
const CLARITY = CLARITY_JS
  ? `${fs.readFileSync(CLARITY_JS, "utf8")}\nwindow.clarity("start", { projectId: "e2e", upload: "https://www.clarity.ms/collect", delay: 200 });`
  : `(() => {${COMMON}
  // A recording: the address, where the visitor came from, the text (unless masked) and the links clicked, masked or not.
  let on = false, t;
  const send = (more) => on && hit("https://www.clarity.ms/collect", { url: location.href, ref: document.referrer, ...more });
  const page = () => send({ text: document.querySelector("[data-clarity-mask]") ? "" : document.body.innerText.slice(0, 1200) });
  const stop = () => { on = false; window.clarity = () => {}; };
  const start = () => { on = true; window.clarity = (command) => { if (command === "stop") stop(); }; window.clarity.v = "0"; page(); };
  start();
  // A new address starts it again, a moment later.
  onAddress(() => { if (on) { stop(); setTimeout(start, 250); } });
  new MutationObserver(() => { clearTimeout(t); t = setTimeout(page, 150); }).observe(document.body, { childList: true, subtree: true });
  addEventListener("click", (e) => { const a = e.target.closest && e.target.closest("a"); if (a) send({ link: a.href }); }, true);
})();`;

(async () => {
  const withClarity = (await (await fetch(`${BASE}/login`)).text()).includes("www.clarity.ms");
  const stamp = Date.now().toString(36);
  const token = () => crypto.randomBytes(24).toString("base64url");
  async function user(name) {
    const [u] = await sql`insert into users (email, name) values (${`${name}.private.${stamp}@example.com`}, 'Priya Private') returning id`;
    return u.id;
  }
  /** A business open around the clock, with one service. */
  async function business(owner, name, plan, google, meta) {
    const slug = `e2e-${name}-${stamp}`;
    const [b] = await sql`
      insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days, ga_measurement_id, meta_pixel_id)
      values (${plan}, ${owner}, ${slug}, 'Private Studio', 'UTC', 'GB', 'GBP', 'email', 0, 30, false, 30, ${google}, ${meta}) returning id`;
    for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${b.id}, ${d}, 0, 1440)`;
    const [s] = await sql`
      insert into services (business_id, slug, name, kind, duration_minutes, price_minor, deposit_minor, coupon_code, coupon_percent)
      values (${b.id}, 'intro', 'Intro call', 'one_on_one', 30, 2500, 0, 'HALF', 50) returning id`;
    return { id: b.id, slug, service: s.id };
  }
  const owner = await user("owner");
  const pro = await business(owner, "private", "starter", "G-PRIVATE123", "123456789012345");

  /** Anything here in what a tag sends is a leak. */
  const secrets = new Map();
  const secret = (what, value) => (secrets.set(value, what), value);

  const browser = await chromium.launch();
  /** Someone's browser, a phone unless said otherwise. `hits` is everything asked of or sent to Google, Meta or Clarity. */
  async function visitor({ block = false, ...options } = {}) {
    const ctx = await browser.newContext({ ...devices["iPhone 13"], timezoneId: "UTC", ...options });
    ctx.setDefaultTimeout(10000);
    // Clarity's real script: have it send plain text, in requests this can read.
    if (CLARITY_JS) await ctx.addInitScript(() => { delete window.CompressionStream; navigator.sendBeacon = () => false; });
    const hits = [];
    await ctx.route(/^https:\/\/([a-z-]+\.)*(googletagmanager\.com|google-analytics\.com|facebook\.net|facebook\.com|clarity\.ms)\//, async (r) => {
      const url = new URL(r.request().url());
      if (block) return r.abort();
      const script = url.pathname === "/gtag/js" ? GOOGLE : url.pathname.endsWith("/fbevents.js") ? META : url.pathname.startsWith("/tag/") ? CLARITY : null;
      const { referer = "", origin = "*" } = r.request().headers();
      hits.push({ host: url.hostname, script: !!script, sent: { ...Object.fromEntries(url.searchParams), body: r.request().postData() ?? "" }, referrer: referer });
      const headers = { "access-control-allow-origin": origin, "access-control-allow-credentials": "true" };
      return r.fulfill(script ? { contentType: "text/javascript", body: script } : { status: 204, headers, body: "" });
    });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource|ERR_FAILED/.test(m.text())) errors.push(`console: ${m.text()}`);
    });
    return { ctx, page, hits, close: () => ctx.close() };
  }
  /** Checks that no tag was sent anything it must not have. */
  const clean = (hits, msg) => {
    const found = new Set();
    for (const h of hits) {
      const text = decodeURIComponent(JSON.stringify([h.sent, h.referrer]).replace(/%(?![0-9a-f]{2})/gi, "%25")).toLowerCase();
      for (const [value, what] of secrets) if (text.includes(value.toLowerCase())) found.add(`${what} to ${h.host}${h.sent.en || h.sent.ev ? ` (${h.sent.en || h.sent.ev})` : ""}`);
    }
    check(!found.size, found.size ? `${msg}. Sent: ${[...found].join("; ")}` : msg);
  };
  const events = (hits, name) => hits.filter((h) => (h.sent.en ?? h.sent.ev) === name);
  const details = (h) => JSON.parse(h.sent.ep ?? h.sent.cd);
  const tags = (page) => page.evaluate(() => ["gtag", "fbq", "clarity"].filter((k) => k in window));
  const pickTime = async (f) => {
    const slot = f.locator("button", { hasText: /^\d{1,2}:\d{2}/ }).first();
    await slot.waitFor();
    await slot.click();
    await f.getByRole("button", { name: "Continue" }).click();
  };
  const booked = (f) => seen(f.getByRole("heading", { name: /You’re booked/ }));
  /** Fills in what's still empty and books. Returns the private link's token. */
  async function book(page, name, email, frame = page) {
    if (name) await frame.locator("#name").fill(name);
    if (email) await frame.locator("#email").fill(email);
    await frame.getByLabel("Anything we should know?").fill(secret("a note", `Note ${token().slice(0, 10)}`));
    await frame.getByRole("button", { name: "Confirm booking" }).click();
    const onBooking = () => page.frames().find((f) => /\/b\//.test(f.url()));
    await until(onBooking, 15000);
    return secret("a booking link", new URL(onBooking()?.url() ?? "http://x/b/none").pathname.split("/")[2]);
  }
  /** One person's visit. When it breaks, the others still run. */
  const story = (fn) => fn().catch((e) => check(false, `${String(e.message).split("\n")[0]} (${/e2e-private-links\.cjs:\d+/.exec(e.stack)?.[0]})`));

  /* ---------- A client books, changes the time, cancels and looks around ---------- */
  let adaToken = "none";
  await story(async () => {
    const ada = await visitor();
    const p = ada.page;
    await p.goto(`${BASE}/${pro.slug}`);
    await p.getByRole("link", { name: /Intro call/ }).click();
    await p.waitForURL(`**/${pro.slug}/intro`);
    await pickTime(p);
    check((await until(() => tags(p).then((t) => t.length === 2))) && events(ada.hits, "page_view").length > 0 && events(ada.hits, "PageView").length > 0, "public booking pages run the business's Google tag and Meta Pixel");
    await p.locator("#phone").fill(secret("a phone number", "+447400123456"));
    adaToken = await book(p, secret("a name", "Ada Quill"), secret("an email", `ada.${stamp}@example.com`));
    check(await booked(p), "she lands on her booking's page");
    check(!(await tags(p)).length, "no tag runs there");
    const lead = events(ada.hits, "generate_lead");
    check(lead.length === 1 && details(lead[0]).value === 25 && details(lead[0]).currency === "GBP", "Google gets one generate_lead with the price");
    check(["Schedule", "Lead"].every((e) => events(ada.hits, e).length === 1 && details(events(ada.hits, e)[0]).value === 25), "Meta gets one Schedule and one Lead with the price");
    check([...lead, ...events(ada.hits, "Lead")].every((h) => new URL(h.sent.dl).pathname === `/${pro.slug}/intro`), "both come from the public page");
    await p.reload();
    await booked(p);
    await p.getByTestId("reschedule").click();
    await p.waitForURL("**/reschedule");
    // Tomorrow: late in the evening today has too few times left.
    await pickDay(p, 1);
    await p.locator("button", { hasText: /^\d{1,2}:\d{2}/ }).nth(3).click();
    await p.getByRole("button", { name: "Continue" }).click();
    await p.getByRole("button", { name: "Confirm new time" }).click();
    await p.waitForURL("**/b/*?moved=1");
    await settle();
    check(events(ada.hits, "generate_lead").length === 1, "reloading and moving it send no second conversion");
    clean(ada.hits, "booking, reloading and moving it sends no private link or details");
    await p.getByRole("button", { name: /Cancel booking/ }).click();
    await p.getByRole("button", { name: /Yes, cancel|Cancel booking/ }).last().click();
    const again = p.getByRole("link", { name: "Book another time" });
    await again.waitFor();
    const before = ada.hits.length;
    await again.click();
    await p.waitForURL(`**/${pro.slug}`);
    check(await until(() => events(ada.hits.slice(before), "page_view").length > 0), "the tags run again on the public page she goes on to");
    clean(ada.hits, "going from the booking to the public page doesn't name the booking as where she came from");
    await p.goBack();
    await p.waitForURL(`**/b/${adaToken}**`);
    await settle();
    clean(ada.hits, "going back to the booking sends nothing about it");
    check(!ada.hits.some((h) => h.host.endsWith("clarity.ms")), "Pro pages carry none of CalBuz's Clarity");
    await ada.close();
  });

  /* ---------- Back to the booking form after booking ---------- */
  await story(async () => {
    const ben = await visitor();
    const p = ben.page;
    await p.goto(`${BASE}/${pro.slug}/intro`);
    await pickTime(p);
    await book(p, secret("a name", "Ben Marsh"), secret("an email", `ben.${stamp}@example.com`));
    await booked(p);
    await p.goBack();
    await p.waitForURL(`**/${pro.slug}/intro`);
    await pickTime(p);
    check(await seen(p.getByRole("button", { name: "Confirm booking" }).and(p.locator(":enabled"))), "going back from a booking opens a booking form that works");
    await p.getByLabel("Discount code").fill("HALF");
    await book(p, "Ben Marsh", `ben.${stamp}@example.com`);
    const half = events(ben.hits, "generate_lead");
    check(half.length === 2 && details(half[1]).value === 12.5, "a second booking counts too, less its discount");
    clean(ben.hits, "booking twice sends no private link or details");
    await ben.close();
  });

  /* ---------- A form that sends people on with their name and email filled in ---------- */
  await story(async () => {
    const questions = [{ id: "n", label: "Your name", type: "name", options: [], required: true }, { id: "e", label: "Your email", type: "email", options: [], required: true }];
    await sql`insert into routing_forms (business_id, slug, title, questions, rules, fallback)
              values (${pro.id}, 'start', 'Where to start', ${sql.json(questions)}, '[]', ${sql.json({ kind: "service", serviceId: pro.service, staffId: null })})`;
    const cleo = await visitor();
    const p = cleo.page;
    const mail = secret("an email", `cleo.${stamp}@example.com`);
    await p.goto(`${BASE}/${pro.slug}/r/start`);
    await until(() => tags(p).then((t) => t.length === 2));
    await p.getByLabel("Your name").fill(secret("a name", "Cleo Vance"));
    await p.getByLabel("Your email").fill(mail);
    await p.getByRole("button", { name: "Continue" }).click();
    await p.waitForURL(`**/${pro.slug}/intro**`);
    await pickTime(p);
    check((await p.locator("#name").inputValue()) === "Cleo Vance" && (await p.locator("#email").inputValue()) === mail, "a routing form fills in the booking form");
    check(await until(() => events(cleo.hits, "page_view").some((h) => new URL(h.sent.dl).pathname === `/${pro.slug}/intro`)), "the booking page after it counts as a page view");
    await book(p);
    check(events(cleo.hits, "generate_lead").length === 1 && events(cleo.hits, "Lead").length === 1, "its booking counts as a conversion");
    clean(cleo.hits, "a routing form sends no name or email");
    await cleo.close();
  });

  /* ---------- Forms sent before the page's scripts have loaded, on a slow connection ---------- */
  await story(async () => {
    const kit = await visitor();
    const p = kit.page;
    const mail = secret("an email", `kit.${stamp}@example.com`);
    const posts = [];
    p.on("request", (r) => { if (r.isNavigationRequest()) posts.push(`${r.method()} ${new URL(r.url()).pathname}${/kit/i.test(new URL(r.url()).search) ? " with details" : ""}`); });
    let late = true;
    await p.route(/\/_next\/static\/.*\.js/, (r) => (late ? r.abort() : r.continue()));
    await p.goto(`${BASE}/${pro.slug}/r/start`);
    await p.getByLabel("Your name").fill(secret("a name", "Kit Doyle"));
    await p.getByLabel("Your email").fill(mail);
    await p.getByRole("button", { name: "Continue" }).click();
    check(await p.waitForURL(`**/${pro.slug}/intro**`).then(() => posts.includes(`POST /${pro.slug}/r/start`), () => false), "a routing form sent early leads on, and is posted");
    const day = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
    const free = JSON.stringify(await (await fetch(`${BASE}/api/availability?b=${pro.slug}&s=intro&from=${day}&days=1`)).json()).match(/\d{4}-\d\d-\d\dT[\d:.]+Z/g);
    await p.goto(`${BASE}/${pro.slug}/intro?start=${encodeURIComponent(free[7])}`);
    posts.length = 0;
    await p.locator("#name").fill("Kit Doyle");
    await p.locator("#email").fill(mail);
    await p.getByRole("button", { name: "Confirm booking" }).click();
    const there = await p.waitForURL("**/b/*?new=1").then(() => true, () => false);
    check(there && posts[0] === `POST /${pro.slug}/intro`, `a booking form sent early books and opens the booking${there ? "" : ` (${posts.join(", ")})`}`);
    check(!posts.some((x) => x.endsWith("with details")), "neither its name nor its email is ever in the booking form's address");
    if (there) secret("a booking link", new URL(p.url()).pathname.split("/")[2]);
    late = false;
    await p.reload();
    check(await booked(p), "the client sees that it's booked");
    await settle();
    clean(kit.hits, "forms sent early send no private link or details");
    await kit.close();
  });

  /* ---------- A link that carries a name and email ---------- */
  await story(async () => {
    const dev = await visitor();
    const p = dev.page;
    const mail = secret("an email", `dev.${stamp}@example.com`);
    await p.goto(`${BASE}/${pro.slug}/intro?utm_source=newsletter&name=${encodeURIComponent(secret("a name", "Dev Anand"))}&email=${encodeURIComponent(mail)}`);
    await pickTime(p);
    check((await p.locator("#name").inputValue()) === "Dev Anand" && (await p.locator("#email").inputValue()) === mail, "the form starts with them");
    const view = await until(() => events(dev.hits, "page_view")[0]);
    check(!!view && new URL(view.sent.dl).search === "?utm_source=newsletter", "the tags see the campaign in the address, without the name and email");
    await p.locator("#email").fill("not an address@");
    await p.evaluate(() => { document.querySelector("form").noValidate = true; });
    await p.getByRole("button", { name: "Confirm booking" }).click();
    check((await seen(p.getByText("Please check your email address."))) && (await p.locator("#name").inputValue()) === "Dev Anand", "a mistake is pointed out, and the form keeps what was typed");
    await p.locator("#email").fill(mail);
    await book(p);
    clean(dev.hits, "a link with a name and email sends neither");
    await dev.close();
  });

  /* ---------- Private links: nothing runs there at all ---------- */
  const once = secret("a one-time link", token());
  const memberToken = secret("a member's link", token());
  const pollToken = secret("a poll link", token());
  const waitToken = secret("a waiting list link", token());
  const copyToken = secret("a link to stop copies", token());
  const giftToken = secret("a gift card's link", token());
  const giftCode = secret("a gift card's code", "PRVT-GFTC-ARDS");
  const invoiceToken = secret("an invoice's link", token());
  await story(async () => {
    await sql`insert into single_use_links (business_id, service_id, token, label) values (${pro.id}, ${pro.service}, ${once}, 'For Eve')`;
    await sql`insert into members (business_id, email, name, link_token) values (${pro.id}, ${secret("an email", `fay.${stamp}@example.com`)}, ${secret("a name", "Fay Orme")}, ${memberToken})`;
    const [poll] = await sql`insert into polls (business_id, service_id, title, token) values (${pro.id}, ${pro.service}, 'Team kickoff', ${pollToken}) returning id`;
    await sql`insert into poll_options (poll_id, start_at) values (${poll.id}, now() + interval '3 days')`;
    await sql`insert into waitlist_entries (business_id, service_id, name, email, from_date, to_date, timezone, token)
              values (${pro.id}, ${pro.service}, 'Eve Lind', ${`eve.${stamp}@example.com`}, current_date + 2, current_date + 3, 'UTC', ${waitToken})`;
    await sql`insert into booking_copies (business_id, email, token) values (${pro.id}, ${`ivy.${stamp}@example.com`}, ${copyToken})`;
    await sql`insert into gift_cards (business_id, number, code, token, status, currency, amount_minor, balance_minor, activated_at)
              values (${pro.id}, 1001, ${giftCode}, ${giftToken}, 'active', (select currency from businesses where id = ${pro.id}), 100000, 100000, now())`;
    await sql`insert into invoices (business_id, label, token, currency, seller, buyer, lines, total_minor, issued_on, visit_on)
              values (${pro.id}, 'INV-1001', ${invoiceToken}, 'GBP', ${sql.json({ name: "Private Studio", details: "", taxNumber: null, taxTitle: false })},
                      ${sql.json({ name: secret("a name", "Eve Lind Ltd"), details: "" })}, ${sql.json([{ text: "Intro call", note: null, quantity: 1, amountMinor: 2500 }])}, 2500, current_date, current_date)`;
    const eve = await visitor();
    const p = eve.page;
    await p.goto(`${BASE}/s/${once}`);
    await pickTime(p);
    await book(p, secret("a name", "Eve Lind"), secret("an email", `eve.${stamp}@example.com`));
    check(await booked(p), "a one-time link books");
    await p.goto(`${BASE}/${pro.slug}/m/${memberToken}`);
    await p.getByTestId("member-home-services").getByRole("link").first().click();
    await p.waitForURL("**/intro?m=**");
    await pickTime(p);
    await book(p);
    check(await booked(p), "a member's link books");
    await p.goto(`${BASE}/p/${pollToken}`);
    check(await seen(p.getByTestId("vote-form")), "a poll opens");
    await p.goto(`${BASE}/w/${waitToken}`);
    check(await seen(p.getByTestId("waitlist-request")), "a place on the waiting list opens");
    await p.goto(`${BASE}/c/${copyToken}`);
    check(await seen(p.getByTestId("copy-details")), "a colleague's page opens");
    await p.goto(`${BASE}/g/${giftToken}`);
    check(await seen(p.getByTestId("gift-code")), "a gift card opens");
    await p.goto(`${BASE}/i/${invoiceToken}`);
    check(await seen(p.getByTestId("invoice")), "an invoice opens");
    await settle();
    check(!eve.hits.length, `one-time links, members' pages, polls, the waiting list, copies, gift cards and invoices load no tag${eve.hits.length ? ` (${[...new Set(eve.hits.map((h) => h.host))].join(", ")})` : ""}`);
    await eve.close();
  });
  const PRIVATE = { "a booking": `/b/${adaToken}`, "a one-time link": `/s/${once}`, "a poll": `/p/${pollToken}`, "the waiting list": `/w/${waitToken}`, "a colleague's page": `/c/${copyToken}`, "a gift card": `/g/${giftToken}`, "an invoice": `/i/${invoiceToken}`, "a member's page": `/${pro.slug}/m/${memberToken}`, "a member's booking form": `/${pro.slug}/intro?m=${memberToken}`, "an unsubscribe link": "/unsubscribe/none" };
  const telling = [];
  for (const [what, path] of Object.entries(PRIVATE)) if ((await fetch(BASE + path)).headers.get("referrer-policy") !== "strict-origin") telling.push(what);
  check(!telling.length, `private pages tell the next page only which site it was${telling.length ? `: not ${telling.join(", ")}` : ""}`);

  /* ---------- Only a Meta Pixel; and a browser that blocks tags ---------- */
  await story(async () => {
    const metaOnly = await business(owner, "meta", "starter", null, "543210987654321");
    const gus = await visitor();
    await gus.page.goto(`${BASE}/${metaOnly.slug}/intro`);
    await pickTime(gus.page);
    await book(gus.page, secret("a name", "Gus Ode"), secret("an email", `gus.${stamp}@example.com`));
    check(["Schedule", "Lead"].every((e) => events(gus.hits, e).length === 1) && !events(gus.hits, "page_view").length, "bookings count in Meta without a Google tag");
    clean(gus.hits, "Meta alone gets no private link or details");
    await gus.close();
  });
  await story(async () => {
    const hal = await visitor({ block: true });
    await hal.page.goto(`${BASE}/${pro.slug}/intro`);
    await pickTime(hal.page);
    const t0 = Date.now();
    await book(hal.page, secret("a name", "Hal Boyd"), secret("an email", `hal.${stamp}@example.com`));
    check((await booked(hal.page)) && Date.now() - t0 < 6000, "booking works when the browser blocks the tags");
    await hal.close();
  });

  /* ---------- Inside a frame on the business's own website ---------- */
  await story(async () => {
    const ivy = await visitor(devices["Desktop Chrome"]);
    const site = `${BASE}/their-website`;
    await ivy.ctx.route(site, (r) => r.fulfill({ contentType: "text/html", body: `<h1>Studio</h1><iframe src="/${pro.slug}/intro" width="900" height="800"></iframe>` }));
    await ivy.page.goto(site);
    const frame = ivy.page.frameLocator("iframe");
    await pickTime(frame);
    await book(ivy.page, secret("a name", "Ivy Tran"), secret("an email", `ivy.${stamp}@example.com`), frame);
    check((await booked(frame)) && ivy.page.url() === site, "a booking page in a frame stays in its frame");
    clean(ivy.hits, "a booking page in a frame sends no private link or details");
    await ivy.close();
  });

  /* ---------- CalBuz's own Clarity: Free booking pages, and CalBuz's own pages ---------- */
  if (withClarity) await story(async () => {
    const lee = await user("lee");
    const free = await business(lee, "free", "free", null, null);
    const recordings = (v) => v.hits.filter((h) => h.host === "www.clarity.ms" && !h.script);
    const jo = await visitor();
    const p = jo.page;
    await p.goto(`${BASE}/${free.slug}/intro`);
    await pickTime(p);
    check(await until(() => recordings(jo).length), "Free: Clarity runs on the public booking page");
    const joMail = secret("an email", `jo.${stamp}@example.com`);
    await book(p, secret("a name", "Jo Abbot"), joMail);
    check(await booked(p), "Free: the booking is made");
    await settle();
    check(!(await tags(p)).length && !JSON.stringify(jo.hits).includes("You’re booked"), "Free: Clarity doesn't run on the client's booking");
    const link = secret("a one-time link", token());
    await sql`insert into single_use_links (business_id, service_id, token) values (${free.id}, ${free.service}, ${link})`;
    const before = jo.hits.length;
    await p.goto(`${BASE}/s/${link}`);
    const badge = p.getByRole("link", { name: "Booking by CalBuz" });
    await seen(badge);
    await settle();
    check(jo.hits.length === before, "Free: a one-time link shows the badge without Clarity");
    await badge.click();
    await p.waitForURL(`${BASE}/`);
    check(await until(() => jo.hits.length > before), "Free: the badge leads to CalBuz's homepage, where Clarity runs");
    await p.goBack();
    await p.waitForURL("**/s/**");
    await settle();
    clean(jo.hits, "Free: Clarity gets no private link or details");
    await jo.close();

    // The owner goes from a public page to the dashboard, in the same document.
    const cookie = token();
    await sql`insert into sessions (id, user_id, expires_at) values (${crypto.createHash("sha256").update(cookie).digest("hex")}, ${lee}, now() + interval '1 day')`;
    const o = await visitor(devices["Desktop Chrome"]);
    await o.ctx.addCookies([{ name: "calbuz_session", value: cookie, url: BASE }]);
    await o.page.goto(`${BASE}/help`);
    check(await until(() => recordings(o).length), "Clarity runs on CalBuz's public pages");
    await o.page.evaluate(() => { window.here = true; });
    await o.page.getByTestId("help-contact").getByRole("link", { name: "Contact support" }).click();
    await o.page.waitForURL("**/app/support**");
    await settle();
    await settle();
    const n = o.hits.length;
    await openMenu(o.page, "Clients");
    await o.page.getByRole("link", { name: "All clients" }).first().click();
    await o.page.waitForURL("**/app/clients");
    await o.page.locator(`a[href="mailto:${joMail}"]`).click();
    await settle();
    check((await o.page.evaluate(() => window.here)) && o.hits.length === n, "it stops when the owner goes on to the dashboard");
    await o.page.getByLabel("Search clients").fill("Jo Abbot");
    await o.page.getByLabel("Search clients").press("Enter");
    await o.page.waitForURL("**/app/clients?q=**");
    await seen(o.page.getByText("Jo Abbot"));
    await settle();
    await sql`update businesses set plan = 'business' where id = ${free.id}`;
    await sql`insert into staff (business_id, name, portal_token_hash, portal_role) values (${free.id}, 'Lee', ${`member:${lee}`}, 'desk')`;
    await o.page.goto(`${BASE}/m/staff`);
    check(await seen(o.page.getByText(/Jo Abbot/)), "a staff schedule opens");
    await settle();
    check(o.hits.length === n, "searching for a client and opening a staff schedule load no Clarity");
    clean(o.hits, "Clarity gets no client's name or email from them");
    await o.close();
  });
  else console.log("skipped: Clarity (build with NEXT_PUBLIC_CLARITY_ID=e2e)");

  await browser.close();
  await sql.end();
  if (errors.length) {
    console.log(`\n${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nPrivate links: all good.");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
