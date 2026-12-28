/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for the phone app: install steps, notifications (sign-up, what is sent and to whom,
 * several brands, logging a device out), the service worker and the offline page.
 *
 * No browser here can reach a real notification service. The pages get a stand-in for signing up, with real
 * keys, and the server writes each encrypted message to INTEGRATIONS_MOCK_FILE, where this test decrypts it.
 * Runs against a server with INTEGRATIONS_MOCK=1 and INTEGRATIONS_KEY, on a LOCAL database:
 *
 *   BASE_URL=http://localhost:3000 INTEGRATIONS_MOCK_FILE=... npm run test:e2e:phone
 *
 * PLAIN_URL, when set, is a second server without INTEGRATIONS_KEY.
 */
require("dotenv/config");
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const ece = require("http_ece");
const sharp = require("sharp");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const MOCK = process.env.INTEGRATIONS_MOCK_FILE;
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/phone";
const SITE = "https://www.calbuz.com";
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!MOCK) {
  console.error("Set INTEGRATIONS_MOCK_FILE to the server's mock file.");
  process.exit(1);
}

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";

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
async function until(fn, timeout = 10000, every = 150) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}

/** A device's own keys, and its address at Google's notification service. */
function newDevice(name) {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${name}-${crypto.randomBytes(6).toString("hex")}`;
  const sent = () =>
    fs.readFileSync(MOCK, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.type === "push" && l.endpoint === endpoint)
      .map((l) => ({ headers: l.headers, ...JSON.parse(ece.decrypt(Buffer.from(l.body, "base64"), { version: "aes128gcm", privateKey: ecdh, authSecret: auth.toString("base64url") }).toString()) }));
  return { endpoint, p256dh: ecdh.getPublicKey().toString("base64url"), auth: auth.toString("base64url"), sent };
}

/** In the page: signing up for notifications, and whether CalBuz was opened from its icon. */
const standIn = ({ device, installed }) => {
  if (installed) {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q === "(display-mode: standalone)" ? { matches: true, addEventListener() {}, removeEventListener() {} } : real(q));
  }
  if (!device) {
    delete window.PushManager; // Safari on an iPhone, outside the installed app
    return;
  }
  const at = (k) => localStorage.getItem(`e2e-${k}`);
  Object.defineProperty(Notification, "permission", { get: () => at("permission") ?? "default" });
  Notification.requestPermission = async () => {
    localStorage.setItem("e2e-permission", at("answer") ?? "granted");
    return Notification.permission;
  };
  const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const mine = () => at("signed-up") && {
    endpoint: at("endpoint") ?? device.endpoint,
    options: { applicationServerKey: bytes(at("signed-up")).buffer },
    getKey: (name) => bytes(device[name]).buffer,
    unsubscribe: async () => (localStorage.removeItem("e2e-signed-up"), true),
  };
  PushManager.prototype.getSubscription = async () => mine() || null;
  PushManager.prototype.subscribe = async (o) => {
    if (Notification.permission !== "granted" || !o.userVisibleOnly) throw new DOMException("Not allowed", "NotAllowedError");
    localStorage.setItem("e2e-signed-up", btoa(String.fromCharCode(...o.applicationServerKey)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""));
    return mine();
  };
};

(async () => {
  const stamp = Date.now().toString(36);
  const email = `owner.phone.${stamp}@example.com`;
  const [user] = await sql`insert into users (email, name, tour_done_at) values (${email}, 'Sara Owner', now()) returning id`;
  const signIn = async () => {
    const token = crypto.randomBytes(32).toString("base64url");
    const id = crypto.createHash("sha256").update(token).digest("hex");
    await sql`insert into sessions (id, user_id, expires_at, auth_method) values (${id}, ${user.id}, now() + interval '1 day', 'password')`;
    return { token, id };
  };
  // The address starts with "app": booking pages must stay out of the service worker's hands.
  const slug = `apple-spa-${stamp}`;
  const business = async (name, at, brandOf = null) => {
    const [b] = await sql`
      insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days, brand_of)
      values (${brandOf ? "business" : "free"}, ${user.id}, ${at}, ${name}, 'Asia/Karachi', 'PK', 'PKR', 'email', 0, 60, false, 30, ${brandOf}) returning id`;
    for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${b.id}, ${d}, 0, 1440)`;
    await sql`insert into services (business_id, slug, name, kind, duration_minutes, price_minor) values (${b.id}, 'massage', 'Massage', 'one_on_one', 60, 0)`;
    return b;
  };
  const spa = await business("Apple Spa", slug);
  const rows = (where = sql`true`) => sql`select * from push_subscriptions where user_id = ${user.id} and ${where} order by created_at`;

  // The full browser: Playwright's usual headless one can't show notifications.
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: "chromium" });
  const watch = (pg, who) => {
    pg.on("pageerror", (e) => errors.push(`${who} pageerror: ${e.message}`));
    pg.on("console", (m) => {
      if (m.type() === "error" && !/404|403|Failed to load resource|net::ERR/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
  };
  const open = async (who, { ua, session, device, installed = false, phone = true, base = BASE }) => {
    const ctx = await browser.newContext({
      ...(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 } }),
      ...(ua ? { userAgent: ua } : {}), timezoneId: "Asia/Karachi", locale: "en-GB",
    });
    if (session) await ctx.addCookies([{ name: "calbuz_session", value: session.token, url: base }]);
    await ctx.addInitScript(standIn, { device: device && { endpoint: device.endpoint, p256dh: device.p256dh, auth: device.auth }, installed });
    ctx.setDefaultTimeout(12000);
    const pg = await ctx.newPage();
    watch(pg, who);
    return { ctx, pg };
  };
  const status = (pg) => pg.getByTestId("device-notifications");
  const visitor = await open("visitor", { phone: false, device: newDevice("visitor") });
  let clients = 0;
  /** A client books the first free time in two days. */
  const book = async (at) => {
    const name = `Client ${++clients}`;
    const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const { days } = await (await fetch(`${BASE}/api/availability?b=${at}&s=massage&from=${date}&days=2`)).json();
    await visitor.pg.goto(`${BASE}/${at}/massage?start=${encodeURIComponent(days[0].slots[clients].start)}`);
    await visitor.pg.getByRole("button", { name: "Continue" }).or(visitor.pg.getByLabel("Your name")).first().waitFor();
    if (await visitor.pg.getByRole("button", { name: "Continue" }).count()) await visitor.pg.getByRole("button", { name: "Continue" }).click();
    await visitor.pg.getByLabel("Your name").fill(name);
    await visitor.pg.locator("#email").fill(`client${clients}.${stamp}@example.com`);
    await visitor.pg.getByRole("button", { name: "Confirm booking" }).click();
    await visitor.pg.waitForURL(/\/b\//, { timeout: 15000 });
    return name;
  };

  // ---- The app file
  const manifest = await (await visitor.ctx.request.get(`${BASE}/manifest.webmanifest`)).json();
  check(manifest.id === "/app" && manifest.start_url === "/app" && manifest.scope === "/" && manifest.display === "standalone", "the app opens the dashboard, and keeps the identity it always had");
  const pictures = [...manifest.icons, ...manifest.shortcuts.flatMap((s) => s.icons), ...manifest.screenshots];
  let wrong = [];
  for (const { src, sizes, type } of pictures) {
    const res = await visitor.ctx.request.get(BASE + src);
    const { width, height } = res.ok() ? await sharp(await res.body()).metadata() : {};
    if (!res.ok() || !res.headers()["content-type"].startsWith(type) || (sizes !== "any" && sizes !== `${width}x${height}`)) wrong.push(src);
  }
  check(!wrong.length, `every icon and picture is there in its stated size ${wrong}`);
  check(manifest.shortcuts.length === 4 && manifest.shortcuts.every((s) => s.url.startsWith("/app/")), "shortcuts lead into the dashboard");

  // ---- The page that the code on a computer leads to, for someone who isn't logged in
  const qr = await visitor.pg.goto(`${BASE}/features/phone-app`);
  check(qr.ok() && (await seen(visitor.pg.getByAltText(/QR code/))), "on a computer, the phone app's page shows a code to scan");
  await visitor.pg.screenshot({ path: `${SHOTS}/feature-computer.png`, fullPage: true });
  for (const [who, ua, words] of [["iphone", IPHONE, /Safari.*Share.*Add to Home Screen/s], ["android", ANDROID, /Add to Home screen or Install app/]]) {
    const guest = await open(`${who} guest`, { ua });
    await guest.pg.goto(`${BASE}/features/phone-app#install`);
    const steps = guest.pg.getByTestId("install-steps");
    check((await seen(steps)) && words.test(await steps.innerText()), `on ${who === "iphone" ? "an iPhone" : "Android"} it shows the steps for that phone`);
    await guest.pg.screenshot({ path: `${SHOTS}/feature-${who}.png`, fullPage: true });
    await guest.ctx.close();
  }
  await visitor.pg.goto(`${BASE}/${slug}`);
  await visitor.pg.getByTestId("service-list").waitFor();
  check(!(await visitor.pg.locator('link[rel="manifest"]').count()), "a client's page never offers the owner's app, on Free too");
  await visitor.pg.goto(`${BASE}/`);
  check((await visitor.pg.locator('link[rel="manifest"]').count()) === 1, "CalBuz's own pages do");

  // ---- An iPhone, in Safari
  const safari = await open("iphone", { ua: IPHONE, session: await signIn() });
  await safari.pg.goto(`${BASE}/app`);
  const card = safari.pg.getByTestId("phone-card");
  check((await seen(card)) && (await card.getAttribute("data-step")) === "install", "Today suggests the home screen on a phone");
  check(await seen(safari.pg.getByRole("link", { name: "Get booking alerts on your phone" })), "and it's a getting-started step");
  await safari.pg.screenshot({ path: `${SHOTS}/iphone-today.png` });
  await card.getByRole("link", { name: "Show me how" }).click();
  await safari.pg.waitForURL(/settings\/phone/);
  const steps = safari.pg.getByTestId("install-steps");
  check((await seen(steps.getByText("Add to Home Screen"))) && (await steps.getByText("Safari").count()) === 1, "iPhone steps: Safari, Share, Add to Home Screen");
  check(await seen(status(safari.pg).getByText(/Add CalBuz to your home screen first/)), "notifications wait for the installed app");
  await safari.pg.screenshot({ path: `${SHOTS}/iphone-settings.png`, fullPage: true });
  await safari.pg.goto(`${BASE}/app`);
  await card.getByLabel("Close").click();
  await safari.pg.reload();
  await safari.pg.getByText("Getting started").waitFor();
  await sleep(400);
  check(!(await card.count()), "closing the card keeps it closed");
  await safari.ctx.close();

  // ---- An Android phone, in Chrome: the browser's own install window
  const chrome = await open("android", { ua: ANDROID, session: await signIn(), device: newDevice("chrome") });
  await chrome.pg.goto(`${BASE}/app/settings/phone`);
  check(await seen(chrome.pg.getByTestId("install-steps").getByText("Add to Home screen")), "Android steps when the browser has no install window");
  await chrome.pg.evaluate(() => {
    const offer = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: async () => { window.asked = true; window.dispatchEvent(new Event("appinstalled")); return { outcome: "accepted" }; } });
    window.dispatchEvent(offer);
  });
  await chrome.pg.getByRole("button", { name: "Install CalBuz" }).click();
  check((await chrome.pg.evaluate(() => window.asked)) && (await seen(chrome.pg.getByTestId("install-done"))), "Install opens the browser's window, then says where to find the app");
  await chrome.ctx.close();

  // ---- The installed app: notifications
  const phone = newDevice("phone");
  const session = await signIn();
  const app = await open("app", { ua: IPHONE, session, device: phone, installed: true });
  await app.pg.goto(`${BASE}/app`);
  const ask = app.pg.getByTestId("phone-card");
  check((await seen(ask)) && (await ask.getAttribute("data-step")) === "notify", "the app asks about notifications");
  await app.pg.screenshot({ path: `${SHOTS}/app-today.png` });
  await ask.getByRole("button", { name: "Turn on notifications" }).click();
  await until(() => phone.sent().length);
  await until(async () => !(await ask.count()));
  check(!(await ask.count()) && (await seen(app.pg.locator("li", { hasText: "Get booking alerts on your phone" }).locator("span.line-through"))), "the card goes, and the getting-started step is ticked");
  const [row] = await rows();
  check(row?.endpoint === phone.endpoint && row.session_id === session.id && row.device === "iPhone", "the phone is signed up, tied to its login");
  const [hello] = phone.sent();
  check(hello?.notification.title === "Notifications are on" && phone.sent().length === 1, "the first notification shows it works");
  const [, jwt, key] = /^vapid t=([^,]+), ?k=(.+)$/.exec(hello.headers.Authorization) ?? [];
  const [head, claims, signature] = jwt.split(".");
  const point = Buffer.from(key, "base64url");
  const publicKey = crypto.createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") } });
  const { aud, exp, sub } = JSON.parse(Buffer.from(claims, "base64url"));
  check(
    crypto.verify("sha256", Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))
      && aud === "https://fcm.googleapis.com" && exp * 1000 - Date.now() < 86_400_000 && exp * 1000 > Date.now() && sub === "mailto:hello@calbuz.com",
    "it is signed the way notification services check",
  );
  check(hello.headers["Content-Encoding"] === "aes128gcm" && Number(hello.headers.TTL) === 86_400 && hello.headers.Urgency === "high", "sent encrypted, right away, for up to a day");

  // ---- What a booking sends
  let name = await book(slug);
  await until(() => phone.sent().length === 2);
  let last = phone.sent().at(-1);
  check(last.notification.title.includes(name) && last.notification.body.includes("Massage"), `a booking buzzes the phone: ${last.notification.title} / ${last.notification.body}`);
  check(last.web_push === 8030 && last.notification.navigate === `${SITE}/app/bookings?q=${encodeURIComponent(name)}` && last.notification.app_badge === "1", "it opens that booking, at the address the app was installed from, with 1 on the icon");
  check((await rows())[0].last_sent_at !== null, "the last notification's time is kept");
  const before = phone.sent().length;
  await sql`insert into notifications (business_id, kind, title) values (${spa.id}, 'announcement', 'News from CalBuz')`;
  await app.pg.goto(`${BASE}/app/settings/phone`);
  await status(app.pg).getByText("On for this device").waitFor();
  check(phone.sent().length === before, "opening the app sends nothing");
  await status(app.pg).getByRole("button", { name: "Send a test" }).click();
  check((await seen(status(app.pg).getByText(/Sent\./))) && phone.sent().at(-1).notification.title === "It works", "Send a test");
  check(await seen(app.pg.getByTestId("devices").getByText("This device")), "the phone is in the device list");
  await app.pg.screenshot({ path: `${SHOTS}/app-settings.png`, fullPage: true });

  // ---- A second device, which the first logs out
  const laptop = newDevice("laptop");
  const second = await signIn();
  const desk = await open("laptop", { session: second, device: laptop, phone: false });
  await desk.pg.goto(`${BASE}/app/settings/phone`);
  check(await seen(desk.pg.getByAltText(/QR code/)), "a computer shows a code to scan");
  await status(desk.pg).getByRole("button", { name: "Turn on notifications" }).click();
  await desk.pg.getByText("On for this device").waitFor();
  check((await rows()).length === 2, "both devices are signed up");
  await desk.pg.screenshot({ path: `${SHOTS}/laptop-settings.png`, fullPage: true });
  await desk.pg.emulateMedia({ colorScheme: "dark" });
  await desk.pg.reload();
  await desk.pg.getByText("On for this device").waitFor();
  await desk.pg.screenshot({ path: `${SHOTS}/laptop-settings-dark.png`, fullPage: true });
  name = await book(slug);
  await until(() => laptop.sent().length === 2 && phone.sent().length === 4);
  check(laptop.sent().at(-1).notification.title.includes(name) && phone.sent().at(-1).notification.title.includes(name), "a booking reaches both");
  await app.pg.reload();
  app.pg.once("dialog", (d) => d.accept());
  await app.pg.getByTestId("devices").getByRole("button", { name: "Log out" }).click();
  await until(async () => (await rows()).length === 1);
  check((await rows())[0].endpoint === phone.endpoint && !(await sql`select 1 from sessions where id = ${second.id}`).length, "logging the laptop out ends its login and its notifications");
  await desk.pg.goto(`${BASE}/app`);
  check(await desk.pg.waitForURL(/\/login/, { timeout: 8000 }).then(() => true, () => false), "the laptop has to log in again");
  await desk.ctx.close();
  const unlisted = await signIn(); // a device without notifications, so it isn't in the list
  await app.pg.reload();
  app.pg.once("dialog", (d) => d.accept());
  await app.pg.getByTestId("elsewhere").getByRole("button", { name: "Log out everywhere else" }).click();
  await app.pg.getByTestId("elsewhere").waitFor({ state: "detached" }); // only shown while there is another login
  const logins = await sql`select id from sessions where user_id = ${user.id}`;
  check(logins.length === 1 && logins[0].id !== unlisted.id && (await rows()).length === 1, "a device that isn't listed can be logged out too, and this one stays logged in");

  // ---- Several brands
  const studio = await business("Pear Studio", `pear-${stamp}`, spa.id);
  await sql`update businesses set plan = 'business' where id = ${spa.id}`;
  await sql`update notifications set read_at = now() where business_id = ${spa.id}`;
  name = await book(`pear-${stamp}`);
  await until(() => phone.sent().at(-1).notification.title.includes(name));
  last = phone.sent().at(-1).notification;
  check(last.body.startsWith("Pear Studio: "), `the brand is named: ${last.body}`);
  const link = new URL(last.navigate);
  await app.pg.goto(BASE + link.pathname + link.search);
  check(app.pg.url().includes("/app/bookings?q=") && (await seen(app.pg.getByText(name))), "it opens the booking in that brand");
  check((await app.ctx.cookies()).find((c) => c.name === "calbuz_ws")?.value === studio.id, "the app stays in that brand");
  const [other] = await sql`select id from businesses where owner_id <> ${user.id} limit 1`;
  await app.pg.goto(`${BASE}/app/open?brand=${other.id}&to=${encodeURIComponent("https://example.com/")}`);
  check(app.pg.url() === `${BASE}/app` && (await app.ctx.cookies()).find((c) => c.name === "calbuz_ws")?.value === studio.id, "a link can't lead to another site or someone else's brand");
  await app.pg.goto(`${BASE}/app/open?to=${encodeURIComponent("/app/../login")}`);
  check(app.pg.url() === `${BASE}/app`, "nor out of the dashboard");

  // ---- Keeping up
  await sql`update push_subscriptions set device = 'old' where user_id = ${user.id}`;
  await app.pg.goto(`${BASE}/app/bookings`);
  await sleep(1200);
  check((await rows())[0].device === "old", "signed up once per visit, not on every page");
  await app.pg.evaluate(() => { sessionStorage.clear(); localStorage.setItem("e2e-endpoint", "https://fcm.googleapis.com/fcm/send/e2e-moved"); });
  await app.pg.reload();
  await until(async () => (await rows())[0]?.device === "iPhone");
  // The page notes the visit when the server's answer is in, a moment after the row changes. Cleared before that, the next load would count as the same visit.
  await app.pg.waitForFunction(() => sessionStorage.getItem("calbuz-notifications-visit"));
  const kept = await rows();
  check(kept.length === 1 && kept[0].endpoint.endsWith("/e2e-moved"), "a new address replaces the old one on the next visit");
  await app.pg.evaluate(() => { sessionStorage.clear(); localStorage.setItem("e2e-signed-up", localStorage.getItem("e2e-signed-up").replace(/.{8}$/, "AAAAAAAA")); localStorage.removeItem("e2e-endpoint"); });
  await app.pg.reload();
  await until(async () => (await rows())[0]?.endpoint === phone.endpoint);
  check((await rows())[0].endpoint === phone.endpoint && (await app.pg.evaluate(() => !localStorage.getItem("e2e-signed-up").endsWith("AAAAAAAA"))), "signed up with another key: signs up again");
  await sql`update push_subscriptions set endpoint = 'https://fcm.googleapis.com/fcm/send/gone' where user_id = ${user.id}`;
  await app.pg.goto(`${BASE}/app/settings/phone`);
  await status(app.pg).getByRole("button", { name: "Send a test" }).click();
  check((await seen(status(app.pg).getByText(/no longer takes notifications/))) && !(await rows()).length, "an address that is gone is deleted");
  await app.pg.evaluate(() => { localStorage.removeItem("e2e-signed-up"); localStorage.setItem("e2e-endpoint", "https://127.0.0.1/latest/meta-data"); });
  await app.pg.reload();
  await status(app.pg).getByRole("button", { name: "Turn on notifications" }).click();
  check((await seen(status(app.pg).getByText(/don’t work with CalBuz/))) && !(await rows()).length, "an address that isn't a notification service is refused");
  await app.pg.evaluate(() => { localStorage.removeItem("e2e-endpoint"); localStorage.removeItem("e2e-signed-up"); });
  await app.pg.reload();
  await status(app.pg).getByRole("button", { name: "Turn on notifications" }).click();
  await app.pg.getByText("On for this device").waitFor();
  await status(app.pg).getByRole("button", { name: "Turn off" }).click();
  await until(async () => !(await rows()).length);
  check(!(await rows()).length && (await seen(status(app.pg).getByRole("button", { name: "Turn on notifications" }))), "Turn off");
  const quiet = phone.sent().length;
  await book(`pear-${stamp}`);
  await sleep(1200);
  check(phone.sent().length === quiet, "nothing is sent after that");
  await app.pg.evaluate(() => { localStorage.setItem("e2e-permission", "default"); localStorage.setItem("e2e-answer", "denied"); });
  await app.pg.reload();
  await status(app.pg).getByRole("button", { name: "Turn on notifications" }).click();
  check(await seen(status(app.pg).getByText(/turn on Allow Notifications/)), "after a no, it says where to allow them");
  await app.pg.evaluate(() => { localStorage.setItem("e2e-permission", "granted"); localStorage.removeItem("e2e-answer"); });
  await app.pg.reload();
  await status(app.pg).getByRole("button", { name: "Turn on notifications" }).click();
  await app.pg.getByText("On for this device").waitFor();
  await app.pg.getByRole("button", { name: "Account" }).first().click();
  check(await seen(app.pg.getByRole("menuitem", { name: "Phone app" })), "the account menu links to it");
  await app.pg.getByRole("menuitem", { name: "Log out" }).click();
  await app.pg.waitForURL((u) => !u.pathname.startsWith("/app"));
  check(!(await rows()).length, "logging out ends the notifications");
  await app.ctx.close();

  // ---- The service worker: what the phone does with a message, and without a connection
  const real = await open("worker", { ua: ANDROID, session: await signIn(), device: newDevice("worker"), installed: true });
  await real.ctx.grantPermissions(["notifications"], { origin: BASE });
  const cdp = await real.ctx.newCDPSession(real.pg);
  let registration;
  cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => { registration = registrations.find((r) => r.scopeURL === `${BASE}/app`) ?? registration; });
  await cdp.send("ServiceWorker.enable");
  await real.pg.goto(`${BASE}/app`);
  check(await until(async () => registration && (await real.pg.evaluate(() => navigator.serviceWorker.getRegistration("/app").then((r) => !!r?.active)))), "the installed app has its service worker, for the dashboard only");
  /** Runs something inside the service worker. The browser stops and starts it as it likes. */
  const inWorker = async (fn, arg) => {
    for (let tries = 0; ; tries++) {
      try {
        return await real.ctx.serviceWorkers().at(-1).evaluate(fn, arg);
      } catch (err) {
        if (tries === 4) throw err;
        await sleep(200);
      }
    }
  };
  const message = { web_push: 8030, notification: { title: "New booking", body: "Client 9, Massage", navigate: `${SITE}/app/bookings?view=upcoming`, tag: "t1", app_badge: "3" } };
  const deliver = (data) => cdp.send("ServiceWorker.deliverPushMessage", { origin: BASE, registrationId: registration.registrationId, data });
  const shown = () => real.pg.evaluate(async () => (await (await navigator.serviceWorker.getRegistration("/app")).getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, url: n.data.url })));
  await deliver(JSON.stringify(message));
  let list = await until(async () => ((await shown()).length ? shown() : null));
  check(list?.[0].title === "New booking" && list[0].body === "Client 9, Massage" && list[0].url === `${BASE}/app/bookings?view=upcoming`, "a message is shown, and leads to this site's own address");
  await deliver("not json");
  list = await until(async () => ((await shown()).length === 2 ? shown() : null));
  check(list?.some((n) => n.title === "CalBuz" && n.url === `${BASE}/app`), "one it can't read still shows something");
  const click = (tag) => inWorker(async (tag) => {
    const did = {};
    // Only a person's tap may open or focus a window: note it instead.
    self.clients.openWindow = async (url) => void (did.opened = url);
    WindowClient.prototype.focus = async function () { did.focused = this.url; };
    const notification = (await self.registration.getNotifications()).find((n) => n.tag === tag);
    self.dispatchEvent(new NotificationEvent("notificationclick", { notification }));
    for (let i = 0; i < 20 && !did.opened && !did.focused; i++) await new Promise((r) => setTimeout(r, 50));
    return did;
  }, tag);
  check((await click("t1")).opened === `${BASE}/app/bookings?view=upcoming`, "a tap opens its page");
  await deliver(JSON.stringify(message));
  await until(async () => (await shown()).some((n) => n.tag === "t1"));
  await real.pg.goto(`${BASE}/app/bookings?view=upcoming`);
  check((await click("t1")).focused === `${BASE}/app/bookings?view=upcoming`, "or goes to the window that already shows it");
  await real.ctx.setOffline(true);
  await real.pg.goto(`${BASE}/app/calendar`).catch(() => {});
  check(await seen(real.pg.getByRole("heading", { name: "You’re offline" })), "without a connection, the dashboard says so");
  await real.pg.screenshot({ path: `${SHOTS}/offline.png` });
  await real.pg.emulateMedia({ colorScheme: "dark" });
  await real.pg.screenshot({ path: `${SHOTS}/offline-dark.png` });
  const elsewhere = await real.pg.goto(`${BASE}/${slug}`).then(() => "loaded", (e) => e.message);
  check(/ERR_INTERNET_DISCONNECTED|ERR_FAILED/.test(elsewhere), "booking pages are left alone, even one starting with “app”");
  await real.pg.goto(`${BASE}/app/calendar`).catch(() => {});
  await real.pg.getByRole("heading", { name: "You’re offline" }).waitFor();
  await real.ctx.setOffline(false);
  check(await seen(real.pg.getByRole("heading", { name: "Calendar" }), 15000), "it loads by itself once back online");
  const stored = await real.pg.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat());
  check(stored.join() === "/offline.html", `only that page is stored on the device: ${stored}`);
  await real.ctx.close();

  // ---- Without the key that seals ours
  if (process.env.PLAIN_URL) {
    const plain = await open("plain", { session: await signIn(), device: newDevice("plain"), phone: false, base: process.env.PLAIN_URL });
    await plain.pg.goto(`${process.env.PLAIN_URL}/app/settings/phone`);
    check(await seen(plain.pg.getByText("Notifications aren’t available yet.")), "says so when the server isn't set up");
    await plain.ctx.close();
  }

  await browser.close();
  await sql`delete from users where id = ${user.id}`;
  await sql.end();
  if (errors.length) {
    console.log(`\n${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nPhone app: all good.");
})().catch(async (err) => {
  console.error(err);
  if (errors.length) console.log(errors.join("\n"));
  await sql.end().catch(() => {});
  process.exit(1);
});
