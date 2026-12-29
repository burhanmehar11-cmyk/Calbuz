/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end: welcome email, dashboard tour, theme toggle, notifications bell
 * and the support desk (customer ↔ admin), against a running server on a
 * LOCAL database with the demo seed, emails in log mode (no SMTP_URL):
 *   npm run db:seed && npm run build && ADMIN_EMAILS=demo@calbuz.com npm start > server.log
 *   BASE_URL=http://localhost:3000 SERVER_LOG=server.log npm run test:e2e:support
 * Screenshots go to ./e2e-shots/support (or $SHOTS_DIR/support).
 */
require("dotenv/config");
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const LOG = process.env.SERVER_LOG || "server.log";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/support";
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const errors = [];
const check = (cond, msg) => { if (!cond) { errors.push(msg); console.log("FAIL:", msg); } else console.log("ok:", msg); };
const seen = (loc, timeout = 8000) => loc.first().waitFor({ timeout }).then(() => true, () => false);
const logged = async (re, timeout = 8000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (re.test(fs.readFileSync(LOG, "utf8"))) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
};

async function googleContext(browser, email) {
  const [user] = await sql`select id from users where email = ${email}`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method, verified_email)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'google', ${email})`;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  return ctx;
}

(async () => {
  const browser = await chromium.launch();
  const stamp = Date.now();
  const email = `owner${stamp}@example.com`;
  const slug = `support-test-${stamp % 100000}`;

  // ---------- Sign up: welcome email ----------
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, timezoneId: "Europe/London" });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  await p.goto(BASE + "/signup");
  await p.getByLabel("Your name").fill("Nadia Owner");
  await p.getByLabel("Email").fill(email);
  await p.getByLabel("Password").fill("supersecret");
  await p.getByRole("button", { name: "Create account" }).click();
  await p.waitForURL("**/onboarding");
  check(await logged(new RegExp(`to=${email.replace(/[.+]/g, "\\$&")} subject="Welcome to CalBuz"`)), "welcome email sent on sign-up");
  await p.getByLabel("Business name").fill("Nadia Studio");
  await p.getByLabel("Your booking link").fill(slug);
  await p.getByRole("button", { name: "Create my booking page" }).click();
  await p.waitForURL("**/app/services/new?welcome=1");
  check(!(await seen(p.getByTestId("tour"), 1500)), "tour waits for the Today page");
  await p.getByLabel("Name").fill("Consultation");
  await p.getByLabel("Price (£)").fill("20");
  await p.getByRole("button", { name: "Add service" }).click();
  await p.waitForURL("**/app/services");

  // ---------- Tour ----------
  await p.goto(BASE + "/app");
  const tour = p.getByTestId("tour");
  check(await seen(tour.getByText("Welcome to CalBuz, Nadia!")), "tour starts for a new account");
  await p.screenshot({ path: SHOTS + "/01-tour-welcome.png" });
  await tour.getByRole("button", { name: "Show me" }).click();
  check(await seen(tour.getByRole("heading", { name: "Scheduling" })), "tour points at Scheduling");
  await p.screenshot({ path: SHOTS + "/02-tour-step.png" });
  await tour.getByRole("button", { name: "Next" }).click();
  check(await seen(tour.getByRole("heading", { name: "Availability" })), "tour moves on");
  await tour.getByRole("button", { name: "Skip tour" }).click();
  check(!(await seen(tour, 1500)), "tour closes");
  await p.waitForTimeout(500);
  await p.reload();
  check(!(await seen(p.getByTestId("tour"), 2500)), "tour stays closed after reload");
  const [{ tour_done_at }] = await sql`select tour_done_at from users where email = ${email}`;
  check(!!tour_done_at, "tour saved as done");
  await p.getByRole("button", { name: "Help" }).click();
  await p.getByRole("menuitem", { name: "Take the tour" }).click();
  check(await seen(p.getByTestId("tour").getByText("Welcome to CalBuz")), "tour can be taken again");
  await p.getByTestId("tour").getByRole("button", { name: "Close tour" }).click();
  await p.waitForTimeout(500);

  // ---------- Theme toggle ----------
  const dark = () => p.evaluate(() => document.documentElement.classList.contains("dark"));
  await p.getByRole("button", { name: "Switch to dark mode" }).click();
  check(await dark(), "one tap turns dark mode on");
  await p.reload();
  check(await dark(), "dark mode kept after reload");
  await p.getByRole("button", { name: "Switch to light mode" }).click();
  check(!(await dark()), "and back to light");

  // ---------- A client books: the bell ----------
  const visitorCtx = await browser.newContext({ timezoneId: "Europe/London" });
  const v = await visitorCtx.newPage();
  await v.goto(`${BASE}/${slug}/consultation`);
  const slot = v.locator("button", { hasText: /^\d{1,2}:\d{2}/ }).first();
  await slot.waitFor();
  await slot.click();
  await v.getByRole("button", { name: "Continue" }).click();
  await v.getByLabel("Your name").fill("Tom Client");
  await v.getByLabel("Email").fill("tom@example.com");
  await v.getByRole("button", { name: "Confirm booking" }).click();
  await v.waitForURL("**/b/**");
  check(await logged(/✓ Tom Client has been emailed their booking confirmation with a calendar invite at tom@example\.com\./), "owner's email says the client got their confirmation");
  await p.waitForTimeout(1500);
  await p.reload();
  const bell = p.getByRole("button", { name: /^Notifications/ });
  check(await seen(p.getByRole("button", { name: "Notifications, 1 new" })), "bell counts the new booking");
  await bell.click();
  check(await seen(p.getByRole("link", { name: /New booking from Tom Client/ })), "bell lists the booking");
  await p.waitForTimeout(400);
  await p.screenshot({ path: SHOTS + "/03-bell.png" });
  await p.waitForTimeout(800);
  await p.reload();
  check(await seen(p.getByRole("button", { name: "Notifications", exact: true })), "opening the bell marks it read");

  // ---------- The public support page (our Support URL at Zoom and others) and the policies ----------
  const facts = await (await fetch(BASE + "/support")).text();
  check(["Support hours", "First response", "within one working day", "mailto:hello@calbuz.com", 'href="/help"', "Support form"].every((t) => facts.includes(t)), "the support page says when and how to reach us");
  for (const path of ["/privacy", "/terms", "/refunds"]) check((await (await fetch(BASE + path)).text()).includes("mailto:hello@calbuz.com"), `${path} has a contact address`);

  // ---------- Support: customer side ----------
  await p.getByRole("link", { name: "Help & support" }).click();
  await p.waitForURL("**/app/support");
  check(await seen(p.getByTestId("instant-answers").getByText("How do reminders work?")), "instant answers shown");
  await p.getByLabel("Search instant answers").fill("google calendar");
  check(await seen(p.getByText("How do I connect Google Calendar or Outlook?")) && !(await p.getByText("How do I add staff?").isVisible()), "search filters the answers");
  await p.getByLabel("Search instant answers").fill("zzzz nothing");
  check(await seen(p.getByText(/No instant answer for/)), "no-match message");
  check((await p.getByRole("link", { name: /Email hello@calbuz\.com/ }).getAttribute("href")) === "mailto:hello@calbuz.com", "email link");
  check(!(await p.getByLabel("Subject").count()), "form stays closed until asked");
  await p.getByRole("button", { name: "Contact support" }).click();
  await p.getByLabel("What’s it about?").selectOption("problem");
  await p.getByLabel("Subject").fill("Saturday times missing");
  await p.getByLabel("Message").fill("Clients can't see Saturday times on my page.");
  await p.getByRole("button", { name: "Send to CalBuz support" }).click();
  await p.waitForURL("**/app/support/*?sent=1");
  const ticketUrl = p.url().split("?")[0];
  const ticketId = ticketUrl.split("/").pop();
  check(await seen(p.getByText("Waiting for CalBuz")), "request opened");
  check(await logged(/to=hello@calbuz\.com, demo@calbuz\.com subject="You have a new support request: #\d+ Saturday times missing"/), "team inbox and admins emailed");
  check(await logged(new RegExp(`to=${email.replace(/[.+]/g, "\\$&")} subject="We got your message`)), "customer gets a copy");
  await p.screenshot({ path: SHOTS + "/04-ticket.png", fullPage: true });

  // ---------- Support: admin side ----------
  const admin = await googleContext(browser, "demo@calbuz.com");
  const a = await admin.newPage();
  a.on("pageerror", (e) => errors.push("admin pageerror: " + e.message));
  await a.goto(BASE + "/admin/support");
  const waitingCount = async () => Number((await sql`select count(*)::int n from support_tickets where status = 'open'`)[0].n);
  const before = await waitingCount();
  const badge = a.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: /^Support/ });
  check(await seen(badge.getByLabel(`${before} waiting`)), `red count on Support shows ${before} waiting`);
  check(
    (await badge.locator("span.bg-alert").evaluate((el) => getComputedStyle(el).backgroundColor)) !== "rgba(0, 0, 0, 0)",
    "count is on a red badge",
  );
  const row = a.getByRole("link", { name: /Saturday times missing/ });
  check(await seen(row), "admin sees the request under Needs reply");
  await a.screenshot({ path: SHOTS + "/05-admin-list.png", fullPage: true });
  await row.click();
  await a.waitForURL(`**/admin/support/${ticketId}`);
  check(await seen(a.getByText("Clients can't see Saturday times on my page.")), "admin reads the message");
  await a.getByLabel(/^Reply to Nadia Owner/).fill("Saturday is closed in your hours. Open it under Availability.");
  await a.getByRole("button", { name: "Send reply" }).click();
  check(await seen(a.getByText("Reply sent. The customer was emailed.")), "admin reply sent");
  const after = before - 1;
  check(
    after ? await seen(badge.getByLabel(`${after} waiting`)) : !(await seen(badge.locator("span.bg-alert"), 1500)),
    "count drops after the reply",
  );
  check(await logged(new RegExp(`to=${email.replace(/[.+]/g, "\\$&")} subject="Re: #\\d+ Saturday times missing"`)), "customer emailed the reply");
  await a.screenshot({ path: SHOTS + "/06-admin-ticket.png", fullPage: true });

  // ---------- Customer sees the reply ----------
  await p.goto(BASE + "/app");
  check(await seen(p.getByRole("button", { name: "Notifications, 1 new" })), "bell shows the support reply");
  await p.getByRole("button", { name: /^Notifications/ }).click();
  await p.getByRole("link", { name: /The CalBuz team replied/ }).click();
  await p.waitForURL(ticketUrl);
  check(await seen(p.getByText("Saturday is closed in your hours")), "reply in the thread");
  check(await seen(p.getByText("Answered")), "marked answered");
  await p.getByLabel("Add a reply").fill("Thanks, that fixed it!");
  await p.getByRole("button", { name: "Send reply" }).click();
  check(await seen(p.getByText("Sent. We'll email you when we reply.")), "customer reply sent");
  check(await seen(p.getByText("Waiting for CalBuz")), "back to waiting");
  await p.getByRole("button", { name: "Mark as solved" }).click();
  check(await seen(p.getByText("Closed")), "customer closes it");

  // Another account can't open it.
  const other = await browser.newContext();
  const o = await other.newPage();
  await o.goto(BASE + "/login");
  await o.getByLabel("Email").fill("demo@calbuz.com");
  await o.getByLabel("Password").fill("calbuz123");
  await o.getByRole("button", { name: /log in/i }).click();
  await o.waitForURL("**/app**");
  await o.goto(ticketUrl);
  check(await seen(o.locator("h1, h2").filter({ hasText: /could not be found|not found|404/i })) && !(await seen(o.getByText("Saturday times missing"), 500)), "someone else's request is not found");

  // A customer without staff access can't open the admin desk.
  await p.goto(BASE + "/admin/support");
  await p.waitForLoadState("networkidle");
  check(
    /\/login|accounts\.google/.test(p.url()) ||
      ((await seen(p.locator("h1, h2").filter({ hasText: /could not be found|not found|404/i }))) && !(await p.getByTestId("support-tickets").count())),
    "admin desk closed to customers",
  );

  // Dark mode screenshots.
  await p.goto(ticketUrl);
  await p.evaluate(() => { localStorage.setItem("theme", "dark"); });
  await p.reload();
  await p.getByText("Thanks, that fixed it!").waitFor();
  await p.screenshot({ path: SHOTS + "/07-ticket-dark.png", fullPage: true });
  await p.getByRole("button", { name: /^Notifications/ }).click();
  await p.waitForTimeout(400);
  await p.screenshot({ path: SHOTS + "/08-bell-dark.png" });
  await p.evaluate(() => localStorage.removeItem("theme"));

  await browser.close();
  await sql.end();
  if (errors.length) {
    console.log(`\n${errors.length} FAILED`);
    process.exit(1);
  }
  console.log("\nALL GOOD");
})().catch(async (e) => {
  console.error(e);
  await sql.end();
  process.exit(1);
});
