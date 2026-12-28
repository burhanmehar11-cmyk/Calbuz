/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test of the platform admin console, against a running server
 * on a LOCAL database with the demo seed:
 *   npm run db:seed && npm run build && ADMIN_EMAILS=demo@calbuz.com npm start
 *   BASE_URL=http://localhost:3000 npm run test:e2e:admin
 * Real Google sign-in can't run here, so "signed in with Google" sessions are
 * written straight to the database exactly as the Google callback writes them
 * (auth_method google + the verified address). Password logins go through the UI.
 * Screenshots (light and dark, three widths) go to ./e2e-shots/admin (or $SHOTS_DIR/admin).
 */
require("dotenv/config");
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/admin";
fs.mkdirSync(SHOTS, { recursive: true });
const OWNER = "demo@calbuz.com"; // must be in the server's ADMIN_EMAILS
const OTHER = `other.${Date.now()}@example.com`;
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const errors = [];
const check = (cond, msg) => { if (!cond) { errors.push(msg); console.log("FAIL:", msg); } else console.log("ok:", msg); };
const seen = (loc, timeout = 8000) => loc.first().waitFor({ timeout }).then(() => true, () => false);
const cli = (...args) => execFileSync("npx", ["tsx", "scripts/admin.ts", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/** A browser context signed in "with Google" as this address (as the callback would do). */
async function googleContext(browser, email, options = {}) {
  const [user] = await sql`select id from users where email = ${email}`;
  if (!user) throw new Error("no user " + email);
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method, verified_email)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'google', ${email})`;
  const ctx = await browser.newContext(options);
  await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  return ctx;
}
// A 404 page: the console never says "you aren't allowed", it shows nothing.
const isNotFound = async (page) =>
  (await seen(page.locator("h1, h2").filter({ hasText: /could not be found|not found|404/i }), 6000)) &&
  !(await page.getByRole("navigation", { name: "Admin" }).count());
// Sent to Google sign-in (locally Google isn't configured, so the start route lands on /login?error=google_off).
const sentToGoogle = async (page) => {
  await page.waitForURL((u) => u.hostname === "accounts.google.com" || u.pathname === "/login", { timeout: 8000 }).catch(() => {});
  const u = new URL(page.url());
  return u.hostname === "accounts.google.com" || (u.pathname === "/login" && u.searchParams.get("error") === "google_off");
};

async function login(page, email, password, next = "/admin") {
  await page.goto(`${BASE}/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  const watch = (p) => {
    p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
    p.on("console", (m) => { if (m.type() === "error" && !/404|Failed to load resource/.test(m.text())) errors.push("console: " + m.text()); });
  };

  // ---------- Signed out: sent to Google ----------
  const anon = await browser.newContext();
  const a = await anon.newPage();
  await a.goto(BASE + "/admin/customers");
  check(await sentToGoogle(a), "signed-out visitor is sent to Google sign-in");
  check((await a.goto(BASE + "/admin/mfa")).status() === 404 || (await isNotFound(a)), "no authenticator page any more");
  await anon.close();

  // ---------- A second customer (not staff) ----------
  const otherCtx = await browser.newContext();
  const o = await otherCtx.newPage();
  watch(o);
  await o.goto(BASE + "/signup");
  await o.getByLabel("Your name").fill("Other Owner");
  await o.getByLabel("Email").fill(OTHER);
  await o.getByLabel("Password").fill("other-pass-123");
  await o.getByRole("button", { name: "Create account" }).click();
  await o.waitForURL("**/onboarding");
  await o.goto(BASE + "/admin");
  check(await isNotFound(o), "customer owner gets a 404 on /admin");
  await o.goto(BASE + "/admin/bookings");
  check(await isNotFound(o), "customer owner gets a 404 on /admin/bookings");

  // ---------- The admin address with a PASSWORD login doesn't get in ----------
  const pwCtx = await browser.newContext();
  const pw = await pwCtx.newPage();
  await login(pw, OWNER, "calbuz123");
  await pw.waitForLoadState("networkidle");
  check(await sentToGoogle(pw), "admin address on a password login is sent to Google, not let in");
  await pwCtx.close();

  // ---------- A Google login for an address that isn't an admin ----------
  const notAdmin = await googleContext(browser, OTHER);
  const na = await notAdmin.newPage();
  await na.goto(BASE + "/admin");
  check(await isNotFound(na), "Google login for a non-admin address gets a 404");
  await notAdmin.close();

  // ---------- Admin Gmail login: straight in, no authenticator ----------
  const desk = await googleContext(browser, OWNER, { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const p = await desk.newPage();
  watch(p);
  await p.goto(BASE + "/admin");
  check(await seen(p.getByRole("heading", { name: "Overview" })), "admin address signed in with Google lands on Overview, no code asked");
  check(await seen(p.getByText("Active subscriptions")), "Overview shows active subscriptions");
  await p.screenshot({ path: SHOTS + "/overview-light.png", fullPage: true });

  // Alert → filtered list
  const alert = p.locator('a[href^="/admin/bookings?issue="]').first();
  let listUrl;
  if (await alert.count()) {
    await alert.click();
    await p.waitForURL("**/admin/bookings?issue=*");
    listUrl = p.url();
    check(true, "attention item opens a filtered booking list");
  } else {
    await p.goto(BASE + "/admin/bookings?source=online");
    listUrl = p.url();
    check(true, "no open booking alerts; using the online-bookings filter");
  }
  let bookingLink = p.locator('a[href^="/admin/bookings/"][href*="back="]').first();
  if (!(await bookingLink.count())) {
    await p.goto(BASE + "/admin/bookings?source=online");
    listUrl = p.url();
    bookingLink = p.locator('a[href^="/admin/bookings/"][href*="back="]').first();
  }
  await bookingLink.click();
  await p.waitForURL(/\/admin\/bookings\/[0-9a-f-]{36}/);
  check(await seen(p.getByText("Booking history")), "booking timeline shows");
  check(await seen(p.getByText("booking.created").or(p.getByText(/Booked|Booking created/))), "timeline has the creation step");
  await p.screenshot({ path: SHOTS + "/booking-light.png", fullPage: true });
  const bookingUrl = p.url();

  // Booking → workspace → back
  await p.locator('a[href^="/admin/customers/"]').first().click();
  await p.waitForURL(/\/admin\/customers\/[0-9a-f-]{36}/);
  check(await seen(p.getByRole("tab", { name: "Summary" }).or(p.getByRole("link", { name: "Summary" }))), "workspace page opens from the booking");
  await p.screenshot({ path: SHOTS + "/workspace-light.png", fullPage: true });
  const workspaceUrl = p.url();

  // Who sends visits to Google Analytics or Meta: asked when something about those tags has to be explained to them.
  const [tagged] = await sql`select id, ga_measurement_id from businesses where id = ${workspaceUrl.match(/customers\/([0-9a-f-]{36})/)[1]}`;
  const inList = p.locator(`tbody a[href="/admin/customers/${tagged.id}"]`);
  await sql`update businesses set ga_measurement_id = null, meta_pixel_id = null where id = ${tagged.id}`;
  await p.goto(`${BASE}/admin/customers?filter=tags`);
  check((await seen(p.getByRole("link", { name: "Google tag or Pixel" }))) && !(await inList.count()), "the tag filter leaves out a workspace without tags");
  await sql`update businesses set meta_pixel_id = '123456789012345' where id = ${tagged.id}`;
  await p.reload();
  check(await seen(inList), "and lists one with a Pixel");
  await sql`update businesses set ga_measurement_id = ${tagged.ga_measurement_id}, meta_pixel_id = null where id = ${tagged.id}`;
  await p.goto(bookingUrl);
  await p.getByTestId("back-to-list").click();
  await p.waitForURL((u) => u.pathname === "/admin/bookings");
  const wantQuery = new URL(listUrl).searchParams;
  const gotQuery = new URL(p.url()).searchParams;
  check([...wantQuery.keys()].filter((k) => k !== "cursor").every((k) => gotQuery.get(k) === wantQuery.get(k)), "back link returns to the same filtered list");

  await p.goto(workspaceUrl);
  const [contact] = await sql`select u.email from businesses b join users u on u.id=b.owner_id where b.id=${new URL(workspaceUrl).pathname.split("/").pop()}`;
  check(await seen(p.getByText(contact.email, {exact:true})), "owner sees the account email immediately");

  // Search by email never puts the email in the URL
  await p.goto(BASE + "/admin");
  const search = p.getByRole("search").getByRole("textbox").first();
  await search.fill(OWNER);
  await search.press("Enter");
  await p.waitForLoadState("networkidle");
  check(!p.url().includes("@") && !p.url().includes("%40"), "email search keeps the email out of the URL");
  check(/\/admin\/customers/.test(p.url()), "email search opens a customer record");

  // Activity (staff audit), health, billing
  await p.goto(BASE + "/admin/activity?view=staff");
  check(await seen(p.getByText(/Account email searched/i)), "staff audit lists email searches");
  await p.screenshot({ path: SHOTS + "/activity-light.png", fullPage: true });
  await p.goto(BASE + "/admin/health");
  check(await seen(p.getByText("Service status")), "system health page");
  check(await seen(p.getByText("Database")) && (await seen(p.getByText("Healthy"))), "database shows healthy");
  await p.screenshot({ path: SHOTS + "/health-light.png", fullPage: true });
  await p.goto(BASE + "/admin/billing");
  check(await seen(p.getByText("Paddle subscriptions")), "billing shows the Paddle subscriptions panel");
  check(await seen(p.getByTestId("paddle-check").getByText(/4 of 4 plan prices found|PADDLE_API_KEY is not set/)), "billing checks the Paddle connection");
  await p.goto(BASE + "/admin/billing?tab=host");
  check(await seen(p.getByText("Recorded by hosts, by currency")), "host payments are kept apart");
  await p.goto(BASE + "/admin/bookings/slot-check");
  check(await seen(p.getByRole("heading", { name: /unavailable|slot/i })), "slot check page");
  for (const slug of ["plans","settings","reports","networks"]) {
    check((await p.locator(`a[href="/admin/${slug}"]`).count()) > 0, slug+" is linked in navigation");
  }
  await p.goto(BASE + "/admin/health");
  check(await seen(p.getByRole("row", { name: /Admin access.*Configured.*1 admin address/ })), "health shows admin access configured");

  // ---------- Grant support to the second customer; then revoke ----------
  const out = cli("grant", "--email", OTHER, "--role", "support");
  check(/support access granted/.test(out), "CLI grants a support role");
  await o.goto(BASE + "/admin");
  check(await sentToGoogle(o), "granted staff on a password login are sent to Google");
  const supCtx = await googleContext(browser, OTHER);
  const sp = await supCtx.newPage();
  watch(sp);
  await sp.goto(BASE + "/admin");
  check(await seen(sp.getByRole("heading", { name: "Overview" })), "support staff signed in with Google reach Overview");
  await sp.goto(BASE + "/admin/billing");
  check(await isNotFound(sp), "support can't open billing (404)");
  for (const slug of ["plans","settings","networks"]) {
    await sp.goto(BASE + "/admin/" + slug);
    check(await isNotFound(sp), "support cannot open "+slug);
  }
  await sp.goto(BASE + "/admin/bookings");
  check(await seen(sp.getByRole("heading", { name: "Bookings" })), "support can open bookings");
  cli("revoke", "--email", OTHER);
  await sp.goto(BASE + "/admin/bookings");
  check(await isNotFound(sp), "revoked staff lose access on the next request");
  await supCtx.close();

  // ---------- Screenshots: light and dark, desktop / tablet / phone ----------
  const state = await desk.storageState();
  for (const scheme of ["light", "dark"]) {
    for (const [name, viewport] of [["desktop", { width: 1440, height: 1000 }], ["tablet", { width: 820, height: 1180 }], ["phone", { width: 390, height: 844 }]]) {
      const ctx = await browser.newContext({ storageState: state, viewport, colorScheme: scheme, deviceScaleFactor: 1 });
      const s = await ctx.newPage();
      watch(s);
      for (const [slug, path] of [["overview", "/admin"], ["booking", new URL(bookingUrl).pathname], ["health", "/admin/health"]]) {
        await s.goto(BASE + path);
        await s.waitForLoadState("networkidle");
        await s.screenshot({ path: `${SHOTS}/${slug}-${name}-${scheme}.png`, fullPage: name !== "desktop" });
      }
      await ctx.close();
    }
  }

  await browser.close();
  await sql.end();
  if (errors.length) {
    console.log("\nPROBLEMS:\n" + errors.join("\n"));
    process.exit(1);
  }
  console.log("\nALL GOOD");
})().catch((e) => { console.error(e); process.exit(1); });
