/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end smoke test against a running server with the demo seed.
 *   npm run db:seed && npm run build && npm start   (in another terminal)
 *   npm run test:e2e
 * Screenshots go to ./e2e-shots (or $SHOTS_DIR).
 */
const { chromium, devices } = require("playwright");
const fs = require("node:fs");
const SHOTS = process.env.SHOTS_DIR || "e2e-shots";
fs.mkdirSync(SHOTS, { recursive: true });
const BASE = process.env.BASE_URL || "http://localhost:3000";
const errors = [];
const seen = (loc) => loc.first().waitFor({ timeout: 8000 }).then(() => true, () => false);
const check = (cond, msg) => { if (!cond) { errors.push(msg); console.log("FAIL:", msg); } else console.log("ok:", msg); };

(async () => {
  const browser = await chromium.launch();

  // ---------- Client books on a phone ----------
  const phone = await browser.newContext({ ...devices["Pixel 7"], timezoneId: "Asia/Karachi" });
  const p = await phone.newPage();
  p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  await p.goto(BASE + "/glow-salon");
  await p.screenshot({ path: SHOTS + "/1-business.png", fullPage: true });
  await p.getByText("Haircut & blow-dry").waitFor();
  check(true, "business page lists services");
  await p.getByText("Signature facial").click();
  await p.waitForURL("**/glow-salon/facial");
  await p.getByRole("option").first().waitFor();
  // pick first enabled date that isn't selected? the default selection is the first open date
  const timeBtn = p.locator("button", { hasText: /^\d{1,2}:\d{2} (AM|PM)/ }).first();
  await timeBtn.waitFor();
  const chosen = (await timeBtn.innerText()).trim();
  await timeBtn.click();
  await p.screenshot({ path: SHOTS + "/2-times.png", fullPage: true });
  await p.getByRole("button", { name: "Continue" }).click();
  await p.getByLabel("Your name").fill("Ayesha Test");
  await p.getByLabel("WhatsApp number").fill("0300 7654321");
  await p.getByLabel("Your skin type").selectOption("Oily");
  await p.screenshot({ path: SHOTS + "/3-details.png", fullPage: true });
  await p.getByRole("button", { name: "Confirm booking" }).click();
  await p.waitForURL("**/b/**");
  await p.getByText(/You’re booked for/).waitFor();
  await p.screenshot({ path: SHOTS + "/4-confirmed.png", fullPage: true });
  check(await p.getByText("deposit due").isVisible(), "confirmation shows deposit due");
  const wa = await p.getByRole("link", { name: /Message Glow Salon on WhatsApp/ }).getAttribute("href");
  check(wa.startsWith("https://wa.me/923001234567?text="), "WhatsApp link targets business number");
  console.log("  message:", decodeURIComponent(wa.split("text=")[1]));
  const icsHref = await p.getByRole("link", { name: "Add to calendar" }).getAttribute("href");
  const ics = await (await p.request.get(BASE + icsHref)).text();
  check(ics.includes("BEGIN:VEVENT") && ics.includes("Signature facial"), "ICS invite downloads");
  const manageUrl = p.url().split("?")[0];
  // The booking's day in the salon's time zone (Asia/Karachi), for the reminders list.
  const dt = ics.match(/DTSTART:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/);
  const bookedDay = dt
    ? new Date(Date.UTC(+dt[1], +dt[2] - 1, +dt[3], +dt[4], +dt[5]) + 5 * 3600_000).toISOString().slice(0, 10)
    : "";

  // Same slot again should now be gone for facial (only Ayesha does facials)
  await p.goto(BASE + "/glow-salon/facial");
  await p.locator("button", { hasText: /^\d{1,2}:\d{2} (AM|PM)/ }).first().waitFor();
  const firstNow = (await p.locator("button", { hasText: /^\d{1,2}:\d{2} (AM|PM)/ }).first().innerText()).trim();
  check(firstNow !== chosen, `booked slot ${chosen} no longer offered (first is now ${firstNow})`);

  // ---------- A visitor abroad sees their own time zone ----------
  const abroad = await browser.newContext({ timezoneId: "Europe/London", locale: "en-GB" });
  const a = await abroad.newPage();
  a.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  await a.goto(BASE + "/glow-salon/haircut");
  await a.locator("button", { hasText: /^\d{2}:\d{2}/ }).first().waitFor();
  // The visitor's zone is applied just after the page hydrates; give it a moment.
  await a
    .waitForFunction(() => document.getElementById("viewTz")?.value === "Europe/London", null, { timeout: 5000 })
    .catch(() => {});
  check((await a.getByLabel("Time zone").inputValue()) === "Europe/London", "visitor's own time zone picked");
  const londonFirst = (await a.locator("button", { hasText: /^\d{2}:\d{2}/ }).first().innerText()).trim();
  check(/^0[5-9]:|^1[0-5]:/.test(londonFirst), `24-hour London times shown (first ${londonFirst})`);
  await a.screenshot({ path: SHOTS + "/2b-london.png", fullPage: true });
  await abroad.close();

  // ---------- Owner ----------
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const o = await desk.newPage();
  o.on("pageerror", (e) => errors.push("owner pageerror: " + e.message));
  await o.goto(BASE + "/app");
  await o.waitForURL("**/login?next=**");
  await o.getByLabel("Email").fill("demo@calbuz.com");
  await o.getByLabel("Password").fill("wrong-password");
  await o.getByRole("button", { name: "Log in" }).click();
  await o.getByText("Email or password is wrong.").waitFor();
  check(true, "wrong password rejected");
  await o.getByLabel("Password").fill("calbuz123");
  await o.getByRole("button", { name: "Log in" }).click();
  await o.waitForURL(BASE + "/app", { waitUntil: "commit" });
  await o.getByRole("heading", { name: "Today" }).waitFor();
  await o.screenshot({ path: SHOTS + "/5-today.png", fullPage: true });
  const arrived = o.getByRole("button", { name: "Arrived" }).first();
  await arrived.click();
  await o.getByText("Arrived", { exact: true }).first().waitFor();
  check(await seen(o.locator(".badge", { hasText: "Arrived" })), "mark Arrived shows badge");

  await o.goto(BASE + "/app/reminders" + (bookedDay ? `?date=${bookedDay}` : ""));
  await o.getByRole("link", { name: /Send/ }).first().waitFor();
  await o.screenshot({ path: SHOTS + "/6-reminders.png", fullPage: true });
  const sendHref = await o.getByRole("link", { name: /Send/ }).first().getAttribute("href");
  const res = await o.request.get(BASE + sendHref, { maxRedirects: 0 });
  check(res.status() === 302 && /^https:\/\/wa\.me\/\d{8,15}\?text=/.test(res.headers()["location"] || ""), "reminder link redirects to wa.me");
  console.log("  reminder:", decodeURIComponent(res.headers()["location"].split("text=")[1]));
  await o.reload();
  check(await seen(o.locator(".badge", { hasText: "Opened" })), "reminder marked Opened");

  await o.goto(BASE + "/app/bookings?view=pending");
  await o.screenshot({ path: SHOTS + "/7-pending.png", fullPage: true });
  check(await seen(o.getByRole("button", { name: "Approve" })), "pending approvals listed");

  await o.goto(BASE + "/app/bookings/new");
  await o.getByLabel("Client name").fill("Walk In Wali");
  await o.getByLabel("Mobile number").fill("03111222333");
  await o.getByLabel("Time").fill("19:00");
  await o.getByRole("button", { name: "Book it" }).click();
  await o.waitForURL("**/app?date=**");
  check(await seen(o.getByText(/Booked Walk In Wali/)), "walk-in booking created with WhatsApp confirmation prompt");
  await o.screenshot({ path: SHOTS + "/8-walkin.png", fullPage: true });

  await o.goto(BASE + "/app/services/new");
  await o.getByLabel("Name").fill("Mehndi design");
  await o.getByRole("button", { name: "60 min" }).click();
  await o.getByLabel("Price (Rs)").fill("2,000");
  await o.getByRole("button", { name: "Add service" }).click();
  await o.waitForURL(BASE + "/app/services");
  check(await seen(o.getByText("Mehndi design")), "new service created");
  await o.screenshot({ path: SHOTS + "/9-services.png", fullPage: true });

  // One-time link: create, book through it, then it stops working.
  await o.goto(BASE + "/app/services?tab=links");
  await o.getByLabel("Who is it for?").fill("VIP Sana");
  await o.getByRole("button", { name: "Create link" }).click();
  await o.getByText("for VIP Sana").waitFor();
  check(await seen(o.getByText("for VIP Sana")), "one-time link created and listed");
  const links = await o.evaluate(async () => {
    const r = await fetch(location.href);
    return [...(await r.text()).matchAll(/\/s\/([A-Za-z0-9_-]{8,40})/g)].map((m) => m[1]);
  });
  check(links.length > 0, "one-time link token found");
  const once = await phone.newPage();
  await once.goto(BASE + "/s/" + links[0]);
  await once.getByText("Works for one booking").waitFor();
  const t2 = once.locator("button", { hasText: /^\d{1,2}:\d{2} (AM|PM)/ }).first();
  await t2.waitFor();
  await t2.click();
  await once.getByRole("button", { name: "Continue" }).click();
  await once.getByLabel("Your name").fill("Sana VIP");
  await once.getByLabel("WhatsApp number").fill("+44 7400 123456");
  await once.getByRole("button", { name: "Confirm booking" }).click();
  await once.waitForURL("**/b/**");
  check(await seen(once.getByText(/You’re booked for/)), "booked through one-time link (UK number accepted)");
  await once.goto(BASE + "/s/" + links[0]);
  check(await seen(once.getByText("This link has been used")), "one-time link works only once");
  await once.close();

  await o.goto(BASE + "/app/settings/share");
  check(await seen(o.getByText("Show booking on your website")), "embed code page");
  await o.screenshot({ path: SHOTS + "/9b-share.png", fullPage: true });

  await o.goto(BASE + "/app/clients?filter=no_shows");
  check(await seen(o.getByText("Zainab Raza")), "no-show filter finds Zainab");
  await o.goto(BASE + "/app/settings/hours");
  await o.screenshot({ path: SHOTS + "/10-hours.png", fullPage: true });
  check(await seen(o.getByText("Quaid-e-Azam Day")), "holiday presets listed");
  await o.goto(BASE + "/app/settings");
  await o.getByRole("button", { name: "Save settings" }).click();
  await o.getByText("Saved.").waitFor();
  check(true, "settings save");
  await o.goto(BASE + "/app/settings/messages?lang=roman_ur");
  await o.screenshot({ path: SHOTS + "/11-messages.png", fullPage: true });

  // Client cancels from manage link
  await p.goto(manageUrl);
  await p.getByRole("button", { name: "Cancel booking" }).click();
  await p.getByRole("button", { name: "Yes, cancel" }).click();
  // The page refreshes itself after the cancel; if that is slow, a reload
  // still has to show the booking as cancelled.
  const cancelled = p.getByText("This booking is cancelled");
  if (!(await cancelled.waitFor({ timeout: 10000 }).then(() => true, () => false))) {
    await p.reload();
    await cancelled.waitFor({ timeout: 10000 });
  }
  check(true, "client can cancel");

  // ---------- New owner signup → onboarding ----------
  const fresh = await browser.newContext({ ...devices["iPhone 13"], timezoneId: "Asia/Karachi" });
  const n = await fresh.newPage();
  await n.goto(BASE + "/signup");
  await n.getByLabel("Your name").fill("Dr Kamran");
  await n.getByLabel("Email").fill(`kamran${Date.now()}@example.com`);
  await n.getByLabel("Password").fill("supersecret");
  await n.getByRole("button", { name: "Create account" }).click();
  await n.waitForURL("**/onboarding");
  const slug = `kamran-clinic-${Date.now() % 100000}`;
  await n.getByLabel("Business name").fill("Kamran Clinic");
  await n.getByLabel("Your booking link").fill(slug);
  check((await n.getByLabel("Country").inputValue()) === "PK", "country guessed from browser time zone");
  await n.getByLabel("Your WhatsApp number").fill("0321 5556677");
  await n.screenshot({ path: SHOTS + "/12-onboarding.png", fullPage: true });
  await n.getByRole("button", { name: "Create my booking page" }).click();
  await n.waitForURL("**/app/services/new?welcome=1");
  check(await seen(n.getByText(`Your page is live at calbuz.com/${slug}`)), "onboarding creates business and lands on first service");
  await n.goto(BASE + "/app");
  await n.screenshot({ path: SHOTS + "/13-mobile-today.png", fullPage: true });

  // A UK business: email first, pounds, UK holidays.
  const uk = await browser.newContext({ timezoneId: "Europe/London", locale: "en-GB" });
  const u = await uk.newPage();
  u.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  await u.goto(BASE + "/signup");
  await u.getByLabel("Your name").fill("Emma Stone");
  await u.getByLabel("Email").fill(`emma${Date.now()}@example.com`);
  await u.getByLabel("Password").fill("supersecret");
  await u.getByRole("button", { name: "Create account" }).click();
  await u.waitForURL("**/onboarding");
  const ukSlug = `emma-physio-${Date.now() % 100000}`;
  await u.getByLabel("Business name").fill("Emma Physio");
  await u.getByLabel("Your booking link").fill(ukSlug);
  check((await u.getByLabel("Country").inputValue()) === "GB", "UK guessed");
  await u.getByRole("button", { name: "Create my booking page" }).click();
  await u.waitForURL("**/app/services/new?welcome=1");
  await u.getByLabel("Name").fill("Sports massage");
  await u.getByLabel("Price (£)").fill("45");
  await u.getByRole("button", { name: "Add service" }).click();
  await u.waitForURL("**/app/services");
  check(await seen(u.getByText("£45")), "price in pounds");
  await u.goto(BASE + "/app/settings/hours");
  check(await seen(u.getByText("Christmas Day")), "UK holidays added");
  const visitor = await uk.newPage();
  await visitor.goto(BASE + "/" + ukSlug + "/sports-massage");
  const t3 = visitor.locator("button", { hasText: /^\d{2}:\d{2}/ }).first();
  await t3.waitFor();
  await t3.click();
  await visitor.getByRole("button", { name: "Continue" }).click();
  check(await seen(visitor.getByLabel("Email")), "email asked first for UK business");
  await visitor.getByLabel("Your name").fill("Tom Client");
  await visitor.getByLabel("Email").fill("tom@example.com");
  await visitor.screenshot({ path: SHOTS + "/14-uk-details.png", fullPage: true });
  await visitor.getByRole("button", { name: "Confirm booking" }).click();
  await visitor.waitForURL("**/b/**");
  check(await seen(visitor.getByText(/You’re booked for/)), "email-only client booked");
  await uk.close();

  await browser.close();
  console.log(errors.length ? `\n${errors.length} problem(s):\n` + errors.join("\n") : "\nALL GOOD");
  process.exitCode = errors.length ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
