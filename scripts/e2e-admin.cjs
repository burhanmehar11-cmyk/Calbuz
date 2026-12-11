/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test of the platform admin console, against a running server
 * on a LOCAL database with the demo seed and no staff yet.
 *   npm run db:seed && npm run build && STAFF_MFA_KEY=<32+ chars> npm start
 *   BASE_URL=http://localhost:3000 npm run test:e2e:admin
 * It makes the seed owner a platform owner with `npm run admin -- bootstrap --local`,
 * signs up a second customer, and revokes that customer's staff access at the end.
 * Screenshots (light and dark, three widths) go to ./e2e-shots/admin (or $SHOTS_DIR/admin).
 */
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/admin";
fs.mkdirSync(SHOTS, { recursive: true });
const OWNER = "demo@calbuz.com";
const OTHER = `other.${Date.now()}@example.com`;
const errors = [];
const check = (cond, msg) => { if (!cond) { errors.push(msg); console.log("FAIL:", msg); } else console.log("ok:", msg); };
const seen = (loc, timeout = 8000) => loc.first().waitFor({ timeout }).then(() => true, () => false);
const cli = (...args) => execFileSync("npx", ["tsx", "scripts/admin.ts", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

// RFC 6238 TOTP, independent of the app's own code.
function totp(secretB32, now = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secretB32.replace(/[\s=-]/g, "").toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(Math.floor(now / 30000)));
  const h = crypto.createHmac("sha1", key).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
// A 404 page: the console never says "you aren't allowed", it shows nothing.
const isNotFound = async (page) => (await seen(page.getByText(/could not be found|not found|404/i), 6000)) && !(await page.getByRole("navigation", { name: "Admin" }).count());

async function login(page, email, password, next = "/admin") {
  await page.goto(`${BASE}/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}
async function enrol(page) {
  await page.waitForURL("**/admin/mfa/setup");
  await page.getByRole("button", { name: "Start setup" }).click();
  const secretEl = page.getByTestId("totp-secret");
  await secretEl.waitFor();
  const secret = (await secretEl.innerText()).replace(/\s/g, "");
  await page.getByLabel("6-digit code").fill(totp(secret));
  await page.getByRole("button", { name: "Confirm and continue" }).click();
  await page.waitForURL((u) => new URL(u).pathname === "/admin", { timeout: 15000 });
  return secret;
}

(async () => {
  const browser = await chromium.launch();
  const watch = (p) => {
    p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
    p.on("console", (m) => { if (m.type() === "error" && !/404|Failed to load resource/.test(m.text())) errors.push("console: " + m.text()); });
  };

  // ---------- Signed out: sent to sign-in, and back after ----------
  const anon = await browser.newContext();
  const a = await anon.newPage();
  await a.goto(BASE + "/admin/customers");
  await a.waitForURL("**/login?**", { timeout: 8000 }).catch(() => {});
  check(new URL(a.url()).pathname === "/login" && (new URL(a.url()).searchParams.get("next") || "").startsWith("/admin"), "signed-out visitor is sent to sign in");
  await a.goto(BASE + "/admin/bootstrap");
  await a.waitForURL("**/login?**", { timeout: 8000 }).catch(() => {});
  check(new URL(a.url()).pathname === "/login", "bootstrap page isn't open to visitors");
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

  // ---------- Bootstrap the first owner (CLI, local only) ----------
  let out = cli("bootstrap", "--email", OWNER, "--local");
  check(/owner/i.test(out), "CLI makes the seed owner a platform owner");
  let refused = false;
  try { cli("bootstrap", "--email", OTHER, "--local"); } catch { refused = true; }
  check(refused, "a second bootstrap is refused once an owner exists");

  // ---------- Owner: MFA, then the first working slice ----------
  const desk = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const p = await desk.newPage();
  watch(p);
  await login(p, OWNER, "calbuz123");
  await enrol(p);
  check(await seen(p.getByRole("heading", { name: "Overview" })), "owner lands on Overview after MFA");
  check(await seen(p.getByText("Not connected")), "MRR shows Not connected, not a made-up number");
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
  await p.goto(bookingUrl);
  await p.getByTestId("back-to-list").click();
  await p.waitForURL((u) => u.pathname === "/admin/bookings");
  const wantQuery = new URL(listUrl).searchParams;
  const gotQuery = new URL(p.url()).searchParams;
  check([...wantQuery.keys()].filter((k) => k !== "cursor").every((k) => gotQuery.get(k) === wantQuery.get(k)), "back link returns to the same filtered list");

  // Reveal an email: needs a reason, and is recorded
  await p.goto(workspaceUrl);
  await p.getByText("Reveal", { exact: true }).click();
  await p.getByLabel("Reason (recorded)").fill("E2E check: owner asked for help");
  await p.getByRole("button", { name: "Reveal email" }).click();
  check(await seen(p.getByTestId("revealed-email")), "email is revealed after giving a reason");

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
  check(await seen(p.getByText(/staff\.reveal|Revealed/i)), "staff audit lists the reveal");
  await p.screenshot({ path: SHOTS + "/activity-light.png", fullPage: true });
  await p.goto(BASE + "/admin/health");
  check(await seen(p.getByText("Service status")), "system health page");
  check(await seen(p.getByText("Database")) && (await seen(p.getByText("Healthy"))), "database shows healthy");
  await p.screenshot({ path: SHOTS + "/health-light.png", fullPage: true });
  await p.goto(BASE + "/admin/billing");
  check(await seen(p.getByText("Billing provider")), "billing says the provider is not connected");
  await p.goto(BASE + "/admin/billing?tab=host");
  check(await seen(p.getByText("Recorded by hosts, by currency")), "host payments are kept apart");
  await p.goto(BASE + "/admin/bookings/slot-check");
  check(await seen(p.getByRole("heading", { name: /unavailable|slot/i })), "slot check page");
  // Disabled nav items aren't links
  check((await p.locator('a[href="/admin/plans"]').count()) === 0, "unbuilt sections are not dead links");

  // ---------- Grant support to the second customer; then revoke ----------
  refused = false;
  try { cli("grant", "--email", OTHER, "--role", "support"); } catch { refused = true; }
  check(refused, "granting needs a Google-verified account");
  cli("grant", "--email", OTHER, "--role", "support", "--local");
  await o.goto(BASE + "/admin");
  await enrol(o);
  check(await seen(o.getByRole("heading", { name: "Overview" })), "support staff reach Overview after MFA");
  await o.goto(BASE + "/admin/billing");
  check(await isNotFound(o), "support can't open billing (404)");
  await o.goto(BASE + "/admin/bookings");
  check(await seen(o.getByRole("heading", { name: "Bookings" })), "support can open bookings");
  out = cli("revoke", "--email", OTHER);
  await o.goto(BASE + "/admin/bookings");
  check(await isNotFound(o), "revoked staff lose access on the next request");
  let lastOwner = false;
  try { cli("revoke", "--email", OWNER); } catch { lastOwner = true; }
  check(lastOwner, "the last owner can't be revoked");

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
  if (errors.length) {
    console.log("\nPROBLEMS:\n" + errors.join("\n"));
    process.exit(1);
  }
  console.log("\nALL GOOD");
})().catch((e) => { console.error(e); process.exit(1); });
