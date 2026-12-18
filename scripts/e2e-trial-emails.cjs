/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end: the free Pro trial emails from the daily cron. A workspace whose
 * trial ends in 2 days gets "Your free Pro ends on …"; one whose trial ended an
 * hour ago gets "Your free Pro has ended" with an Upgrade to Pro button; a
 * subscriber, an old ended trial and a trial far from its end get neither; and a
 * second run sends nothing twice. Run against a LOCAL database and a server that
 * logs emails (no SMTP):
 *   SERVER_LOG=<server log> CRON_SECRET=… npm run test:e2e:trial-emails
 */
require("dotenv/config");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const CRON = process.env.CRON_SECRET;
const SERVER_LOG = process.env.SERVER_LOG;
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!CRON || !SERVER_LOG) {
  console.error("Set CRON_SECRET and SERVER_LOG.");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const errors = [];
const check = (cond, msg) => { if (!cond) { errors.push(msg); console.log("FAIL:", msg); } else console.log("ok:", msg); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mails = (to) =>
  fs.readFileSync(SERVER_LOG, "utf8")
    .split("[email] to=")
    .slice(1)
    .filter((m) => m.startsWith(`${to} `))
    .map((m) => ({ subject: (m.match(/subject="([^"]*)"/) || [])[1], text: m.slice(0, 3000) }));
const cron = async () => {
  const res = await fetch(`${BASE}/api/cron/reminders`, { headers: { Authorization: `Bearer ${CRON}` } });
  if (!res.ok) throw new Error(`cron answered ${res.status}`);
  return res.json();
};

(async () => {
  const stamp = Date.now().toString(36);
  const HOUR = 3600_000;
  const DAY = 24 * HOUR;
  const made = [];
  async function workspace(label, endsInMs, extra = {}) {
    const email = `trial.${label}.${stamp}@example.com`;
    const [user] = await sql`insert into users (email, name) values (${email}, ${"Sara " + label}) returning id`;
    const [biz] = await sql`
      insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode, trial_ends_at, paddle_subscription_id)
      values ('free', ${user.id}, ${`e2e-trial-${label}-${stamp}`}, ${"Studio " + label}, 'UTC', 'GB', 'GBP', 'email',
              ${new Date(Date.now() + endsInMs)}, ${extra.paddle ?? null}) returning id`;
    made.push({ user: user.id, biz: biz.id });
    return { email, id: biz.id };
  }
  const ending = await workspace("ending", 2 * DAY);
  const ended = await workspace("ended", -1 * HOUR);
  const fresh = await workspace("fresh", 20 * DAY);
  const old = await workspace("old", -5 * DAY);
  const paying = await workspace("paying", -1 * HOUR, { paddle: `sub_e2e_${stamp}` });

  const first = await cron();
  check(first.trialEndingEmails >= 1 && first.trialEndedEmails >= 1, `cron reports both kinds (${first.trialEndingEmails} ending, ${first.trialEndedEmails} ended)`);
  await sleep(500);

  const e1 = mails(ending.email);
  check(e1.length === 1 && /^Your free Pro ends on /.test(e1[0].subject), "trial ending in 2 days: one 'Your free Pro ends on …' email");

  const e2 = mails(ended.email);
  check(e2.length === 1 && e2[0].subject === "Your free Pro has ended: upgrade to keep Pro features", "trial ended an hour ago: one 'has ended' email");
  check(/Your free Pro has ended, Sara/.test(e2[0]?.text || ""), "the ended email greets the owner by first name");
  check(/now on the Free plan/.test(e2[0]?.text || "") && /Upgrade to Pro/.test(e2[0]?.text || ""), "it says they're on Free and offers Upgrade to Pro");
  check(/\/app\/settings\/billing\?plan=pro/.test(e2[0]?.text || ""), "the button goes to Plan & billing with Pro picked");

  check(mails(fresh.email).length === 0, "a trial 20 days from its end gets no email");
  check(mails(old.email).length === 0, "a trial that ended 5 days ago gets no email (only recent ends)");
  check(mails(paying.email).length === 0, "a paying subscriber gets no trial email");

  const [note] = await sql`select title, href from notifications where business_id = ${ended.id} and kind = 'billing.trial_ended'`;
  check(note?.title === "Your free Pro has ended" && note?.href === "/app/settings/billing?plan=pro", "the ended workspace also gets a bell notification");
  const [ev] = await sql`select count(*)::int as n from activity_events where business_id = ${ended.id} and key = 'billing.trial_ended_email'`;
  check(ev.n === 1, "one billing.trial_ended_email event recorded");

  await cron();
  await sleep(500);
  check(mails(ending.email).length === 1 && mails(ended.email).length === 1, "a second run sends neither email again");

  for (const m of made) {
    await sql`delete from businesses where id = ${m.biz}`.catch(() => {});
    await sql`delete from users where id = ${m.user}`.catch(() => {});
  }
  await sql.end();
  if (errors.length) {
    console.log(`\n${errors.length} FAILED:\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nALL GOOD");
})().catch(async (e) => {
  console.error(e);
  await sql.end().catch(() => {});
  process.exit(1);
});
