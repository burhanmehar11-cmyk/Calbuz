/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for who an account belongs to: the sign-up code, "Forgot password", wrong passwords, and
 * Continue with Google on an account whose address was never proven.
 *
 * Needs a build and a LOCAL database. It starts its own servers: one that "sends" mail to its log, one with a
 * stand-in for Google (scripts/fake-google.cjs), and one whose mail server is down.
 *
 *   npm run build && npm run test:e2e:login
 */
require("dotenv/config");
const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/login";
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 2 });
const errors = [];
const check = (cond, msg) => {
  if (!cond) {
    errors.push(msg);
    console.log("FAIL:", msg);
  } else console.log("ok:", msg);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const seen = (loc, timeout = 8000) => loc.first().waitFor({ timeout }).then(() => true, () => false);
async function until(fn, timeout = 8000, every = 100) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const hash = (pw) => {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${crypto.scryptSync(pw, salt, 64).toString("base64")}`;
};
const freePort = () =>
  new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

const CRON_SECRET = "e2e-cron-secret";
const servers = [];
async function serve(env) {
  const port = await freePort();
  const base = `http://localhost:${port}`;
  const inherited = { ...process.env };
  for (const k of ["SMTP_URL", "SIGNUP_CODES", "ADMIN_EMAILS", "NODE_OPTIONS", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) delete inherited[k];
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
    env: { ...inherited, APP_URL: base, CALBUZ_TEST_IP: "1", CRON_SECRET, ...env },
  });
  servers.push(child);
  let log = "";
  for (const s of [child.stdout, child.stderr]) s.on("data", (d) => (log += d));
  if (!(await until(() => fetch(`${base}/login`).then((r) => r.ok, () => false), 30000))) throw new Error("server didn't start:\n" + log);
  return { base, log: () => log };
}

(async () => {
  const [main, withGoogle, broken] = await Promise.all([
    serve({ SIGNUP_CODES: "on" }),
    serve({ GOOGLE_CLIENT_ID: "e2e", GOOGLE_CLIENT_SECRET: "e2e", NODE_OPTIONS: `--require ${path.resolve("scripts/fake-google.cjs")}` }),
    serve({ SMTP_URL: `smtp://127.0.0.1:${await freePort()}` }), // nobody listens there: sending fails
  ]);
  const BASE = main.base;
  /** Emails to one address: { subject, text }. */
  const mails = (to) =>
    [main, withGoogle]
      .flatMap((s) => s.log().split(/^(?=\[email\] to=)/m))
      .filter((m) => m.startsWith(`[email] to=${to} `))
      .map((m) => ({ subject: m.match(/subject="([^"]*)"/)[1], text: m }));
  const stamp = Date.now().toString(36);
  const at = (name) => `${name}.${stamp}@example.com`;
  const codes = (to) => mails(to).filter((m) => /is your CalBuz code/.test(m.subject)).map((m) => m.subject.slice(0, 6));
  const userOf = async (email) => (await sql`select * from users where email = ${email}`)[0];
  const sessionsOf = async (id) => (await sql`select id from sessions where user_id = ${id}`).length;

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  let visitors = 0;
  const visit = async (options = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": `203.0.113.${++visitors}` }, ...options });
    ctx.setDefaultTimeout(12000);
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/404|Failed to load resource|net::ERR/.test(m.text())) errors.push(`console: ${m.text()}`);
    });
    return page;
  };
  const signUp = async (page, email, { base = BASE, query = "", password = "first-password" } = {}) => {
    await page.goto(`${base}/signup${query}`);
    await page.getByLabel("Your name").fill("Nadia Owner");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: /Create account/ }).click();
  };
  const typeCode = async (page, code) => {
    await page.getByLabel("Code").fill(code);
    await page.getByRole("button", { name: "Create account" }).click();
  };
  const logIn = async (page, email, password) => {
    await page.goto(BASE + "/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Log in" }).click();
  };
  const loggedIn = (page) => page.waitForURL(/\/(onboarding|app)(\/|\?|$)/, { timeout: 12000 }).then(() => true, () => false);
  /** Continue with Google, as this person. Google's own page is skipped: the test answers for it. */
  const google = async (page, profile) => {
    const start = await page.request.get(withGoogle.base + "/api/auth/google/start", { maxRedirects: 0 });
    const q = new URL(start.headers().location).searchParams;
    const code = Buffer.from(JSON.stringify(profile)).toString("base64url");
    await page.goto(`${q.get("redirect_uri")}?state=${q.get("state")}&code=${code}`); // one set of cookies: they go by host, not port
    return loggedIn(page);
  };
  const alert = (page, text) => seen(page.getByRole("alert").filter({ hasText: text }));

  // ---------- Sign up with a code ----------
  const A = at("nadia");
  let p = await visit();
  await signUp(p, A);
  await p.waitForURL("**/signup/confirm");
  check(await seen(p.getByText(A)), "sign-up asks for the code and names the address");
  check(!(await userOf(A)), "there's no account before the code");
  check(codes(A).length === 1 && /^\d{6}$/.test(codes(A)[0]), "one code went to the address");
  check(!mails(A)[0].text.includes("Nadia"), "the code email repeats nothing that was typed");
  await p.screenshot({ path: `${SHOTS}/code.png` });
  const good = codes(A)[0];
  const wrong = good === "000000" ? "111111" : "000000";
  await typeCode(p, wrong);
  check(await alert(p, "That code isn't right"), "a wrong code is refused");
  check((await p.getByLabel("Code").inputValue()) === wrong, "what was typed stays in the box");
  await typeCode(p, `${good.slice(0, 3)} ${good.slice(3)}`);
  check(await loggedIn(p), "the right code, pasted with a space, goes on to setting up the page");
  const nadia = await userOf(A);
  check(nadia?.email_confirmed_at && nadia.name === "Nadia Owner" && nadia.password_hash, "the account exists, with its address confirmed");
  check(!(await sql`select 1 from pending_signups where email = ${A}`).length, "the pending sign-up is gone");
  check(await until(() => mails(A).some((m) => m.subject === "Welcome to CalBuz")), "the welcome email follows");
  await p.context().close();

  p = await visit();
  await p.goto(BASE + "/signup/confirm");
  check(await p.waitForURL("**/signup", { timeout: 8000 }).then(() => true, () => false), "the code page without a sign-up goes back to sign up");
  await signUp(p, A);
  check(await alert(p, "already has an account"), "an address with an account can't sign up again");

  // ---------- The code got lost ----------
  const L = at("lost");
  await signUp(p, L);
  await p.waitForURL("**/signup/confirm");
  await sql`update pending_signups set sent_at = now() - interval '31 minutes' where email = ${L}`;
  await typeCode(p, codes(L)[0]);
  check(await alert(p, "no longer works"), "a code stops working after half an hour");
  await p.getByRole("button", { name: "send a new code" }).click();
  check(await seen(p.getByRole("status").filter({ hasText: L })), "a new one can be sent");
  await typeCode(p, codes(L)[0]);
  check(codes(L)[0] === codes(L)[1] || (await alert(p, "isn't right")), "the old one still doesn't work");
  await typeCode(p, codes(L)[1]);
  check(await loggedIn(p), "the new one does");
  await p.context().close();
  p = await visit();

  // ---------- A mistyped address, and the free month ----------
  const typo = at("omar.typo");
  const B = at("omar");
  await signUp(p, typo, { query: `?next=${encodeURIComponent("/app/settings/billing?trial=pro")}` });
  await p.waitForURL("**/signup/confirm");
  await p.getByText("Wrong address?").click();
  await p.getByLabel("Your email address").fill(B);
  await p.getByRole("button", { name: "Send code" }).click();
  check(await alert(p, "We've just sent one"), "a second code has to wait half a minute");
  await sql`update pending_signups set sent_at = now() - interval '1 minute' where email = ${typo}`;
  await p.getByLabel("Your email address").fill(B);
  await p.getByRole("button", { name: "Send code" }).click();
  check(await seen(p.getByRole("status").filter({ hasText: B })), "the code goes to the corrected address");
  check(await seen(p.locator("strong", { hasText: B })), "and the page names it");
  await typeCode(p, codes(typo)[0]);
  check(await alert(p, "isn't right"), "the first code stopped working");
  check((await sql`select sent from pending_signups where email = ${typo}`)[0]?.sent === 1, "what the first address was sent still counts");
  await typeCode(p, codes(B)[0]);
  check(await loggedIn(p), "the new one works");
  check(!!(await userOf(B)) && !(await userOf(typo)), "the account has the corrected address");
  const [asked] = await sql`select trial_requested from sessions where user_id = ${(await userOf(B)).id}`;
  check(asked.trial_requested, "someone who came for the free month still gets it");
  await p.context().close();

  // ---------- Guessing, and flooding someone's inbox ----------
  const C = at("guess");
  p = await visit();
  await signUp(p, C);
  await p.waitForURL("**/signup/confirm");
  const cCode = codes(C)[0];
  await sql`update pending_signups set attempts = 7 where email = ${C}`;
  await typeCode(p, cCode === "000000" ? "111111" : "000000");
  await alert(p, "isn't right");
  await typeCode(p, cCode);
  check(await alert(p, "no longer works"), "after 8 wrong tries even the right code is refused");
  check(!(await userOf(C)), "and there's no account");
  for (let i = 0; i < 6; i++) {
    const v = await visit();
    await signUp(v, C);
    await Promise.race([v.waitForURL("**/signup/confirm"), v.getByRole("alert").first().waitFor()]).catch(() => {});
    if (i === 5) check(await alert(v, "a lot of codes"), "one address gets at most 6 codes an hour");
    await v.context().close();
  }
  check(codes(C).length === 6, `6 codes went out (${codes(C).length})`);
  await p.context().close();

  // ---------- Mail is down: people can still sign up ----------
  const D = at("nomail");
  p = await visit();
  await signUp(p, D, { base: broken.base });
  check(await loggedIn(p), "with the mail server down, sign-up still works");
  check((await userOf(D)).email_confirmed_at === null, "the address counts as unproven");
  await p.context().close();

  // ---------- Forgot password ----------
  p = await visit();
  await p.goto(BASE + "/login");
  await p.getByRole("link", { name: "Forgot password?" }).click();
  await p.waitForURL("**/forgot-password");
  await p.getByLabel("Email").fill(at("nobody"));
  await p.getByRole("button", { name: "Send me a link" }).click();
  check(await seen(p.getByRole("status").filter({ hasText: at("nobody") })), "an unknown address gets the same answer");
  await p.getByLabel("Email").fill(A.toUpperCase());
  await p.getByRole("button", { name: "Send again" }).click();
  await p.getByRole("status").filter({ hasText: A }).waitFor();
  await p.screenshot({ path: `${SHOTS}/forgot.png` });
  const links = (to) => mails(to).filter((m) => /password/i.test(m.subject)).map((m) => m.text.match(/https?:\/\/\S+\/reset-password\/open\?t=\S+/)?.[0]).filter(Boolean);
  check(await until(() => links(A).length === 1), "the account's owner gets a link");
  check(!mails(at("nobody")).length, "nobody else gets an email");

  // Two other devices are logged in.
  const other = await visit();
  await logIn(other, A, "first-password");
  check(await loggedIn(other), "the first password works until then");
  check((await sessionsOf(nadia.id)) === 2, "two logins before the change");
  await p.goto(links(A)[0]);
  await p.waitForURL("**/reset-password");
  check(new URL(p.url()).search === "", "the link's secret isn't left in the address");
  check(await seen(p.getByText(A)), "the page says whose password it is");
  await p.screenshot({ path: `${SHOTS}/reset.png` });
  await p.getByLabel("New password").fill("second-password");
  await p.getByRole("button", { name: "Save and log in" }).click();
  check(await loggedIn(p), "the new password logs in");
  check((await sessionsOf(nadia.id)) === 1, "and ends the other logins");
  await other.goto(BASE + "/app");
  check(await other.waitForURL("**/login*", { timeout: 8000 }).then(() => true, () => false), "the other device is logged out");
  check(await until(() => mails(A).some((m) => m.subject === "Your CalBuz password was changed")), "the owner is told");
  await logIn(other, A, "first-password");
  check(await alert(other, "Email or password is wrong"), "the old password stopped working");
  await other.goto(links(A)[0]);
  check(await seen(other.getByText("This link has been used already")), "the link works once");
  await p.context().close();

  // Without JavaScript, the forms still do their work.
  const plain = await visit({ javaScriptEnabled: false });
  await plain.goto(BASE + "/forgot-password");
  await plain.getByLabel("Email").fill(A);
  await plain.getByRole("button", { name: "Send me a link" }).click();
  check(await until(() => links(A).length === 2), "Forgot password works before the page's scripts have loaded");
  check(!plain.url().includes("example.com"), "and keeps the address out of the URL");
  await plain.context().close();
  await sql`update password_resets set created_at = now() - interval '61 minutes' where user_id = ${nadia.id}`;
  await other.goto(links(A)[1]);
  check(await seen(other.getByText("too old")), "a link stops working after an hour");

  // ---------- Wrong passwords ----------
  for (let i = 0; i < 9; i++) await sql`insert into activity_events (key, category, environment, actor_type, actor_id, channel, result) values ('account.login', 'security', 'test', 'user', ${nadia.id}, 'web', 'failed')`;
  await logIn(other, A, "still-wrong");
  await alert(other, "Email or password is wrong");
  await logIn(other, A, "second-password");
  check(await alert(other, "Too many wrong passwords"), "after 10 wrong passwords in a row the account waits, even for the right one");
  await other.getByRole("link", { name: "Forgot password?" }).click();
  await other.waitForURL("**/forgot-password");
  await other.getByLabel("Email").fill(A);
  await other.getByRole("button", { name: "Send me a link" }).click();
  await until(() => links(A).length === 3);
  await other.goto(links(A)[2]);
  await other.getByLabel("New password").fill("third-password");
  await other.getByRole("button", { name: "Save and log in" }).click();
  check(await loggedIn(other), "a new password by email gets the owner in straight away");
  await other.context().close();
  const again = await visit();
  await logIn(again, A, "third-password");
  check(await loggedIn(again), "and the count starts again");

  // Settings → Change password sends the same link.
  await sql`insert into businesses (owner_id, slug, name, timezone, country, currency, contact_mode) values (${nadia.id}, ${"nadia-" + stamp}, 'Nadia Studio', 'Europe/London', 'GB', 'GBP', 'email')`;
  await sql`update users set tour_done_at = now() where id = ${nadia.id}`;
  await again.goto(BASE + "/app/settings");
  const card = again.getByTestId("login-card");
  check(await seen(card.getByText("with your password")), "Settings says how you log in");
  await card.getByRole("button", { name: "Change password" }).click();
  check(await seen(card.getByRole("status").filter({ hasText: A })), "Change password emails a link");
  check(await until(() => links(A).length === 4), "to the account's address");
  await card.scrollIntoViewIfNeeded();
  await again.screenshot({ path: `${SHOTS}/settings.png` });
  await again.context().close();

  // ---------- Continue with Google ----------
  /** An account made with a password for someone's address, already in use on another device. */
  const squat = async (name, extra = {}) => {
    const email = at(name);
    const [u] = await sql`insert into users ${sql({ email, name, password_hash: hash("not-the-owner"), ...extra })} returning *`;
    const token = crypto.randomBytes(32).toString("base64url");
    await sql`insert into sessions (id, user_id, expires_at, auth_method) values (${sha(token)}, ${u.id}, now() + interval '30 days', 'password')`;
    return { ...u, token };
  };
  const E = await squat("mina");
  const attacker = await visit();
  await attacker.context().addCookies([{ name: "calbuz_session", value: E.token, url: BASE }]);
  await attacker.goto(BASE + "/onboarding");
  check(await seen(attacker.getByRole("heading").first()) && attacker.url().includes("/onboarding"), "someone used another person's address and is logged in");
  const owner = await visit();
  check(await google(owner, { sub: `g-${stamp}-1`, email: E.email, name: "Mina" }), "the address's owner continues with Google");
  let row = await userOf(E.email);
  check(row.id === E.id && row.google_id && row.email_confirmed_at, "it's the same account, now proven");
  check(row.password_hash === null, "the password that was never proven is gone");
  check((await sessionsOf(E.id)) === 1, "only the owner's login is left");
  await attacker.goto(BASE + "/app");
  check(await attacker.waitForURL("**/login*", { timeout: 8000 }).then(() => true, () => false), "the other person is out");
  await logIn(attacker, E.email, "not-the-owner");
  check(await alert(attacker, "signs in with Google"), "and can't log in again");
  check(await until(() => mails(E.email).some((m) => /now logs in with Google/.test(m.subject))), "the owner is told why");

  // They add a password by email. That one is proven, so Google leaves it alone from now on.
  await attacker.goto(BASE + "/forgot-password");
  await attacker.getByLabel("Email").fill(E.email);
  await attacker.getByRole("button", { name: "Send me a link" }).click();
  await until(() => links(E.email).length === 1);
  await owner.goto(links(E.email)[0]);
  await owner.getByLabel("New password").fill("mina-password");
  await owner.getByRole("button", { name: "Save and log in" }).click();
  check(await loggedIn(owner), "the owner sets a password of their own");
  const phone = await visit();
  check(await google(phone, { sub: `g-${stamp}-1`, email: E.email, name: "Mina" }), "and logs in with Google elsewhere");
  row = await userOf(E.email);
  check(!!row.password_hash && (await sessionsOf(E.id)) === 2, "the proven password and the other login stay");

  // Joined before this rule existed: put right at the next Google login.
  const F = await squat("joined", { google_id: `g-${stamp}-2` });
  const joined = await visit();
  check(await google(joined, { sub: `g-${stamp}-2`, email: F.email, name: "Joined" }), "an account joined earlier logs in with Google");
  row = await userOf(F.email);
  check(row.password_hash === null && row.email_confirmed_at && (await sessionsOf(F.id)) === 1, "its unproven password goes too");

  const G = at("fresh");
  const fresh = await visit();
  check(await google(fresh, { sub: `g-${stamp}-3`, email: G, name: "Fresh" }), "a new account with Google");
  check((await userOf(G)).email_confirmed_at !== null, "is proven from the start");

  // ---------- On a phone ----------
  const small = await visit({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await signUp(small, at("small"));
  await small.waitForURL("**/signup/confirm");
  await small.getByText("Wrong address?").click();
  check(await small.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the code page fits a phone");
  await small.screenshot({ path: `${SHOTS}/code-phone.png` });

  // ---------- The daily job ----------
  const mine = `%.${stamp}@example.com`;
  await sql`update pending_signups set sent_at = now() - interval '3 days' where email = ${typo}`;
  await sql`update password_resets set created_at = now() - interval '3 days' where user_id = ${nadia.id}`;
  const cron = await fetch(BASE + "/api/cron/reminders", { headers: { authorization: `Bearer ${CRON_SECRET}` } });
  check(cron.ok, `the daily job runs (${cron.status})`);
  const left = await sql`select email from pending_signups where email like ${mine}`;
  check(!left.some((r) => r.email === typo) && left.some((r) => r.email === at("small")), "it forgets old sign-ups, not today's");
  check(!(await sql`select 1 from password_resets where user_id = ${nadia.id}`).length, "and old password links");
  await browser.close();
})()
  .catch((e) => {
    errors.push(e.stack || String(e));
    console.error(e);
  })
  .finally(async () => {
    for (const s of servers) s.kill();
    await sql.end();
    console.log(errors.length ? `\n${errors.length} PROBLEM(S):\n${errors.join("\n")}` : "\nALL GOOD");
    process.exit(errors.length ? 1 : 0);
  });
