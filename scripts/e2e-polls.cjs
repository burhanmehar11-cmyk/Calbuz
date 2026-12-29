/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for meeting polls: the owner offers times, people vote
 * through the shared link, and booking the winner makes a booking (and a
 * confirmation email) for everyone who can make it. Runs against a server on a
 * LOCAL database, with its log for the emails:
 *
 *   SERVER_LOG=/tmp/server.log BASE_URL=http://localhost:3000 npm run test:e2e:polls
 */
require("dotenv/config");
const { chromium } = require("playwright");
const openMenu = require("./open-menu.cjs");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/polls";
const SERVER_LOG = process.env.SERVER_LOG;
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
const serverLog = () => (SERVER_LOG ? fs.readFileSync(SERVER_LOG, "utf8") : "");
/** The text of the last logged email to this address with this subject start. */
const mailTo = (to, subject) => {
  const log = serverLog();
  const i = log.lastIndexOf(`[email] to=${to} subject="${subject}`);
  return i >= 0 ? log.slice(i, i + 3000) : null;
};


(async () => {
  const stamp = Date.now().toString(36);
  const [user] = await sql`insert into users (email, name) values (${`owner.poll.${stamp}@example.com`}, 'Owner Poll') returning id`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode)
    values ('starter', ${user.id}, ${`e2e-poll-${stamp}`}, 'Poll Studio', 'UTC', 'GB', 'GBP', 'email') returning id`;
  await sql`insert into services (business_id, slug, name, kind, duration_minutes) values (${biz.id}, 'kickoff', 'Kickoff call', 'one_on_one', 30)`;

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

  /* ---------- Owner creates a poll from the sidebar ---------- */
  await o.goto(`${BASE}/app`);
  await openMenu(o, "Booking setup");
  await o.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Meeting polls" }).first().click();
  await o.waitForURL("**/app/polls");
  const form = o.getByTestId("new-poll");
  await form.waitFor();
  const d2 = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const d3 = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  await form.getByLabel("Title").fill("Project kickoff");
  await form.getByLabel("Note").fill("Pick every time that works.");
  await form.getByLabel("Date 1").fill(d2);
  await form.getByLabel("Start 1").fill("10:00");
  await form.getByLabel("Date 2").fill(d2);
  await form.getByLabel("Start 2").fill("10:00");
  await form.getByRole("button", { name: "Create poll" }).click();
  check(await seen(o.getByText("Offer at least two different times.")), "the same time twice isn't a poll");
  await form.getByLabel("Title").fill("Project kickoff");
  await form.getByLabel("Date 1").fill(d2);
  await form.getByLabel("Start 1").fill("10:00");
  await form.getByLabel("Date 2").fill(d2);
  await form.getByLabel("Start 2").fill("11:00");
  await form.getByLabel("Date 3").fill(d3);
  await form.getByLabel("Start 3").fill("09:00");
  await form.getByRole("button", { name: "Create poll" }).click();
  await o.waitForURL("**/app/polls/*?new=1", { timeout: 15000 });
  const link = (await o.getByTestId("poll-link").innerText()).trim();
  const [poll] = await sql`select * from polls where business_id = ${biz.id}`;
  const options = await sql`select id, start_at from poll_options where poll_id = ${poll.id} order by start_at`;
  check(options.length === 3 && link.endsWith(`/p/${poll.token}`), "poll saved with three times and a share link");
  await o.screenshot({ path: `${SHOTS}/01-created.png`, fullPage: true });

  /* ---------- People vote ---------- */
  const voteAs = async (name, mail, picks) => {
    const pg = await browser.newPage({ viewport: { width: 390, height: 844 } });
    watch(pg, name);
    await pg.goto(`${BASE}/p/${poll.token}`);
    await pg.getByTestId("vote-form").waitFor();
    const rows = pg.getByTestId("vote-option");
    for (const [i, choice] of picks.entries()) {
      await rows.nth(i).getByText(choice, { exact: true }).click();
    }
    await pg.getByLabel("Your name").fill(name);
    await pg.getByLabel("Email").fill(mail);
    await pg.getByRole("button", { name: "Send my answers" }).click();
    return pg;
  };
  const ANN = `ann.${stamp}@example.com`;
  const BOB = `bob.${stamp}@example.com`;
  const CAT = `cat.${stamp}@example.com`;
  let pg = await voteAs("Ann", ANN, ["Yes", "Yes", "No"]);
  check(await seen(pg.getByText(/Your answers are saved/)), "Ann's vote saved");
  await pg.screenshot({ path: `${SHOTS}/02-vote.png`, fullPage: true });
  await pg.close();
  pg = await voteAs("Bob", BOB, ["Yes", "No", "No"]);
  await pg.getByText(/Your answers are saved/).waitFor();
  await pg.close();
  pg = await voteAs("Cat", CAT, ["No", "No", "No"]);
  check(await seen(pg.getByText("Mark at least one time that works for you.")), "an all-no vote asks for a time");
  await pg.close();
  pg = await voteAs("Cat", CAT, ["No", "No", "Yes"]);
  await pg.getByText(/Your answers are saved/).waitFor();
  await pg.close();
  pg = await voteAs("Bob B", BOB.toUpperCase(), ["If needed", "Yes", "No"]);
  await pg.getByText(/Your answers are saved/).waitFor();
  await pg.close();
  const votes = await sql`select name, email, answers from poll_votes where poll_id = ${poll.id} order by email`;
  check(votes.length === 3 && votes.find((v) => v.email === BOB)?.name === "Bob B", "voting again with the same email replaces the answers");

  /* ---------- Owner sees results and books the winner ---------- */
  await o.goto(`${BASE}/app/polls/${poll.id}`);
  const eleven = o.getByTestId("poll-option").nth(1);
  check(/2 yes · 0 if needed/.test(await eleven.getByTestId("poll-counts").innerText()) && (await seen(eleven.getByText("Most votes"))), "11:00 leads with two yes votes");
  check(/1 yes · 1 if needed/.test(await o.getByTestId("poll-option").nth(0).getByTestId("poll-counts").innerText()), "10:00 has one yes and one if needed");
  await o.screenshot({ path: `${SHOTS}/03-results.png`, fullPage: true });
  await eleven.getByRole("button", { name: /^Book / }).click();
  check(await seen(o.getByTestId("poll-booked").getByText(/2 bookings made/)), "booking the time confirms two bookings");
  const made = await until(async () => {
    const rows = await sql`select b.start_at, b.status, b.source, c.email from bookings b join clients c on c.id = b.client_id where b.business_id = ${biz.id} order by c.email`;
    return rows.length === 2 ? rows : null;
  });
  check(
    !!made && made.every((b) => b.source === "poll" && b.status === "confirmed" && b.start_at.getTime() === options[1].start_at.getTime()) && made.map((b) => b.email).join() === [ANN, BOB].join(),
    "Ann and Bob are booked at 11:00; Cat isn't",
  );
  const [after] = await sql`select status, chosen_start from polls where id = ${poll.id}`;
  check(after.status === "booked" && after.chosen_start.getTime() === options[1].start_at.getTime(), "poll marked booked at the chosen time");
  if (SERVER_LOG) {
    check(!!(await until(() => mailTo(ANN, "Confirmed: Kickoff call"))), "Ann gets a confirmation email");
    check(!!(await until(() => mailTo(BOB, "Confirmed: Kickoff call"))), "Bob gets a confirmation email");
    check(!serverLog().includes(`[email] to=${CAT}`), "Cat gets nothing");
  }
  await o.reload();
  check(await seen(o.getByTestId("poll-booked")) && !(await o.getByRole("button", { name: /^Book / }).count()), "results show it's booked");

  /* ---------- The public page shows the decision ---------- */
  pg = await browser.newPage();
  await pg.goto(`${BASE}/p/${poll.token}`);
  check(await seen(pg.getByTestId("poll-decided")) && !(await pg.getByTestId("vote-form").count()), "voters see the chosen time instead of the form");
  await pg.close();

  /* ---------- Closing a poll ---------- */
  await o.goto(`${BASE}/app/polls`);
  check(await seen(o.getByTestId("poll-list").getByText("Booked")), "list shows the poll as booked");
  await o.locator("summary", { hasText: "New meeting poll" }).click();
  const f2 = o.getByTestId("new-poll");
  await f2.getByLabel("Title").fill("Spare poll");
  await f2.getByLabel("Date 1").fill(d3);
  await f2.getByLabel("Start 1").fill("12:00");
  await f2.getByLabel("Date 2").fill(d3);
  await f2.getByLabel("Start 2").fill("13:00");
  await f2.getByRole("button", { name: "Create poll" }).click();
  await o.waitForURL("**/app/polls/*?new=1", { timeout: 15000 });
  await o.getByRole("button", { name: "Close voting" }).click();
  const [spare] = await until(async () => {
    const r = await sql`select token, status from polls where business_id = ${biz.id} and title = 'Spare poll'`;
    return r[0]?.status === "closed" ? r : null;
  });
  pg = await browser.newPage();
  await pg.goto(`${BASE}/p/${spare.token}`);
  check(await seen(pg.getByTestId("poll-closed")), "a closed poll takes no votes");
  await pg.close();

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
