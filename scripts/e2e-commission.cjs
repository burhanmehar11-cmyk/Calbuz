/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for commission: rates, the report, who did a visit, and what people see of their own. Against a
 * running server on a LOCAL database.
 *
 *   npm run build && npm start
 *   BASE_URL=http://localhost:3000 npm run test:e2e:commission
 *
 * Screenshots go to ./e2e-shots/commission (or $SHOTS_DIR/commission).
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = `${process.env.SHOTS_DIR || "e2e-shots"}/commission`;
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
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
    await new Promise((r) => setTimeout(r, 150));
  }
}
const seen = (l, timeout = 10000) => l.first().waitFor({ timeout }).then(() => true, () => false);
(async () => {
  const stamp = Date.now().toString(36);
  const DAY = 86400000;
  const token = () => crypto.randomBytes(18).toString("base64url");
  const mail = (name) => `${name.toLowerCase().replace(/\W+/g, ".")}.${stamp}@example.com`;
  const person = async (name) => (await sql`insert into users (email, name, tour_done_at) values (${mail(name)}, ${name}, now()) returning id`)[0].id;
  /** 10:00 (or later) some days ago, in UTC. */
  const ago = (days, hour = 10) => new Date(Math.floor(Date.now() / DAY) * DAY - days * DAY + hour * 3600000);
  const key = (date) => date.toISOString().slice(0, 10);

  async function business(name, plan, more = {}) {
    const owner = await person(`owner-${name}`);
    const row = { plan, owner_id: owner, slug: `e2e-pay-${name}-${stamp}`, name: "Corner Studio", timezone: "UTC", country: "GB", currency: "GBP", contact_mode: "email", ...more };
    const [b] = await sql`insert into businesses ${sql(row)} returning id`;
    const service = async (path, title, over = {}) =>
      (await sql`insert into services ${sql({ business_id: b.id, slug: path, name: title, kind: "one_on_one", capacity: 1, duration_minutes: 60, price_minor: 6000, deposit_minor: 0, ...over })} returning id`)[0].id;
    const staff = async (who, over = {}) => (await sql`insert into staff ${sql({ business_id: b.id, name: who, ...over })} returning id`)[0].id;
    let code = 1000;
    const booked = async (serviceId, who, staffId, start, over = {}) => {
      const [c] = await sql`insert into clients (business_id, name, email) values (${b.id}, ${who}, ${mail(who)}) returning id`;
      return (await sql`insert into bookings ${sql({
        business_id: b.id, service_id: serviceId, client_id: c.id, staff_id: staffId, manage_token: token(), status: "confirmed", source: "online",
        start_at: start, end_at: new Date(start.getTime() + 3600000), total_minor: 6000, code: ++code, confirmation_email_at: new Date(), owner_notified_at: new Date(), ...over,
      })} returning *`)[0];
    };
    return { id: b.id, slug: row.slug, owner, service, staff, booked };
  }

  const browser = await chromium.launch();
  const watch = (page, who) => {
    page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => errors.push(`${who} pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
    return page;
  };
  async function signedIn(userId, who, device = { viewport: { width: 1280, height: 900 } }) {
    const secret = crypto.randomBytes(32).toString("base64url");
    await sql`insert into sessions (id, user_id, expires_at, auth_method) values (${crypto.createHash("sha256").update(secret).digest("hex")}, ${userId}, now() + interval '1 day', 'password')`;
    const ctx = await browser.newContext({ ...device, timezoneId: "UTC" });
    await ctx.addCookies([{ name: "calbuz_session", value: secret, url: BASE, httpOnly: true, sameSite: "Lax" }]);
    return watch(await ctx.newPage(), who);
  }
  const fits = async (page) => (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0;
  const text = async (l) => {
    await l.first().waitFor();
    return (await l.first().innerText()).replace(/\s+/g, " ").trim();
  };

  try {
    /* ---------- Rates ---------- */
    const team = await business("team", "business", { tax: sql.json({ included: true, lines: [{ name: "VAT", rate: 20000 }] }) });
    const cut = await team.service("cut", "Haircut");
    const colour = await team.service("colour", "Colour", { price_minor: 12000 });
    const yoga = await team.service("yoga", "Yoga class", { kind: "group", capacity: 8, price_minor: 1200 });
    const owner = await signedIn(team.owner, "owner");
    await owner.goto(`${BASE}/app/commission`);
    check(await seen(owner.getByTestId("commission-none").getByRole("link", { name: "Go to Team" })), "without a team, the page sends you to Team first");
    const ana = await team.staff("Ana", { sort_order: 1 });
    const ben = await team.staff("Ben", { sort_order: 2 });
    const cara = await team.staff("Cara", { sort_order: 3, active: false });
    await owner.reload();
    await owner.getByTestId("commission-rate").first().waitFor();
    check((await owner.getByTestId("commission-sums").count()) === 0 && (await owner.getByTestId("commission-rate").count()) === 2, "before any rate there's only the list of active people");

    const rateOf = (name) => owner.getByTestId("commission-rate").filter({ hasText: name });
    const first = rateOf("Ana");
    await first.getByText("Set a rate").click();
    await first.getByLabel("Percentage", { exact: true }).fill("400");
    await first.getByLabel("Counts from").fill(key(ago(60)));
    await first.getByRole("button", { name: "Save", exact: true }).click();
    check(await seen(first.getByText("isn’t a percentage")), "400% is refused");
    check((await first.getByLabel("Percentage", { exact: true }).inputValue()) === "400", "what was typed stays in the form");
    await first.getByLabel("Percentage", { exact: true }).fill("40");
    await first.getByRole("button", { name: "Add a service" }).click();
    const special = first.getByTestId("service-rate");
    await special.getByLabel("Service", { exact: true }).selectOption({ label: "Colour" });
    await special.getByLabel("How it’s counted").selectOption("fixed");
    await special.getByLabel("Its rate").fill("25");
    await first.getByRole("button", { name: "Save", exact: true }).click();
    check(await seen(first.getByText("This counts for Ana’s visits from")), "a rate with an exception is saved, and the message stays");
    check(await seen(first.getByText("40%, Colour £25 a visit")), "the list says what Ana earns");

    const second = rateOf("Ben");
    await second.getByText("Set a rate").click();
    await second.getByLabel("How commission is counted").selectOption("fixed");
    await second.getByLabel("Amount", { exact: true }).fill("10");
    await second.getByLabel("Counts from").fill(key(ago(60)));
    await second.getByRole("button", { name: "Save", exact: true }).click();
    check(await seen(second.getByText("£10 a visit")), "Ben earns an amount for each visit");

    /* ---------- The report ---------- */
    await team.booked(cut, "Amy", ana, ago(5), { payment_status: "paid", amount_due_minor: 6000, amount_paid_minor: 6000 });
    await team.booked(colour, "Bea", ana, ago(5, 12), { total_minor: 12000 });
    const later = await team.booked(cut, "Cat", ana, ago(4), { payment_status: "pay_at_visit" });
    await team.booked(cut, "Dee", ana, ago(4, 12), { attendance: "no_show" });
    await team.booked(cut, "Eve", ana, ago(4, 14), { status: "cancelled" });
    await team.booked(cut, "Fay", null, ago(4, 15));
    const both = await team.booked(cut, "Gia", ana, ago(3));
    await sql`insert into booking_hosts (booking_id, staff_id) values (${both.id}, ${ben})`;
    for (const who of ["Hal", "Ian", "Joy"]) await team.booked(yoga, who, ben, ago(3, 12), { total_minor: 1200 });
    await team.booked(cut, "Kim", cara, ago(3, 14));
    await team.booked(cut, "Lou", ana, new Date(Date.now() + 2 * DAY));
    await team.booked(cut, "Old", ana, ago(40));
    const period = `?from=${key(ago(6))}&to=${key(ago(0))}`;
    await owner.goto(`${BASE}/app/commission${period}`);
    const row = (name) => owner.getByTestId("commission-person").filter({ hasText: name });
    // Ana: 40% of £50 twice, £25 for the colour, and 40% of half of £50.
    check((await text(row("Ana"))).startsWith("Ana 4 visits · £225.00 without tax £75.00"), `Ana's figures: ${await text(row("Ana"))}`);
    // Ben: £10 for the visit done together and £10 for the whole class.
    check((await text(row("Ben"))).startsWith("Ben 2 visits · £55.00 without tax £20.00"), `Ben's figures: ${await text(row("Ben"))}`);
    check((await text(row("Cara"))).startsWith("Cara 1 visit · £50.00 without tax £0.00"), `someone paused is there with the visit they did: ${await text(row("Cara"))}`);
    check((await text(owner.getByTestId("commission-sums"))) === "Commission £95.00 Prices without tax £330.00", `the sums: ${await text(owner.getByTestId("commission-sums"))}`);
    const left = await text(owner.getByTestId("commission-left-out"));
    check(left.includes("1 no-show, 1 visit with nobody from your team on it") && left.includes("can still grow"), `what isn't counted is said: ${left}`);
    await row("Ana").locator("summary").click();
    await owner.getByTestId("commission-lines").first().waitFor();
    const lines = await text(row("Ana").getByTestId("commission-lines"));
    check(lines.includes("Colour · Bea") && lines.includes("£25.00 For the visit") && lines.includes("40% of £25.00 · 2 people") && !/Dee|Eve|Lou|Old/.test(lines), `the visits behind it: ${lines}`);
    await row("Ben").locator("summary").click();
    check((await text(row("Ben").getByTestId("commission-lines"))).includes("Yoga class · Hal, Ian, Joy"), "a class is one line with everyone in it");
    await owner.screenshot({ path: `${SHOTS}/report.png`, fullPage: true });

    const file = await owner.context().request.get(`${BASE}/app/commission/export${period}`);
    const csv = (await file.body()).toString("utf8");
    check(csv.trim().split("\n").length === 8 && /Ana,[^\n]*Haircut[^\n]*50\.00,40%,20\.00/.test(csv.replace(/"/g, "")), `the file has every visit: ${csv.split("\n")[1]}`);

    /* ---------- A new rate from a day on ---------- */
    await rateOf("Ana").getByText("Change", { exact: true }).click();
    check((await rateOf("Ana").getByLabel("Counts from").inputValue()) === key(ago(60)), "a change right after saving corrects the same rate");
    await sql`update commissions set created_at = now() - interval '3 days' where staff_id = ${ana}`;
    await owner.reload();
    const again = rateOf("Ana");
    await again.getByText("Change", { exact: true }).click();
    check((await again.getByLabel("Counts from").inputValue()) === key(ago(0)), "later, a new rate starts today");
    await again.getByLabel("Percentage", { exact: true }).fill("50");
    await again.getByLabel("Counts from").fill(key(ago(4)));
    await again.getByRole("button", { name: "Save", exact: true }).click();
    check(await seen(again.getByText("Earlier, from")), "the earlier rate stays in the list");
    // 40% of £50, £25, 50% of £50 and 50% of £25.
    check(await until(async () => (await text(row("Ana"))).includes("£82.50")), `visits before that day keep their rate: ${await text(row("Ana"))}`);
    await owner.screenshot({ path: `${SHOTS}/rates.png`, fullPage: true });

    /* ---------- Only what's paid ---------- */
    const settings = owner.getByTestId("commission-settings");
    await settings.getByText("Count a visit only once it’s paid").click();
    await settings.getByRole("button", { name: "Save" }).click();
    check(await until(async () => (await text(row("Ana"))).includes("£57.50")), `a visit with money to come waits: ${await text(row("Ana"))}`);
    check((await text(owner.getByTestId("commission-left-out"))).includes("1 visit with money still to come"), "and the page says so");
    await sql`update bookings set payment_status = 'paid', amount_paid_minor = 6000 where id = ${later.id}`;
    await owner.reload();
    check((await text(row("Ana"))).includes("£82.50"), "paid, it counts");

    /* ---------- What people see ---------- */
    const ben1 = await person("Ben");
    await sql`update staff set portal_role = 'personal', portal_token_hash = ${`member:${ben1}`} where id = ${ben}`;
    const phone = await signedIn(ben1, "ben", devices["iPhone 13"]);
    await phone.goto(`${BASE}/m/staff`);
    check((await seen(phone.getByText("Next seven days"))) && (await phone.getByTestId("own-commission").count()) === 0, "people don't see commission until the owner shows it");
    await settings.getByText("Show people what they earn").click();
    await settings.getByRole("button", { name: "Save" }).click();
    await seen(settings.getByText("Saved."));
    await phone.reload();
    const own = phone.getByTestId("own-commission");
    const mine = await text(own);
    const amounts = [...mine.matchAll(/£(\d+\.\d\d)/g)].reduce((sum, m) => sum + Number(m[1]), 0);
    check(mine.includes("£10 a visit") && amounts === 20, `Ben sees his own, this month and last: ${mine}`);
    for (const d of await own.locator("details").all()) await d.locator("summary").click();
    const all = await text(own);
    check(all.includes("Yoga class") && !/Ana|Hal|Bea|Colour/.test(all) && (await fits(phone)), "with the visits, without clients or anyone else's figures");
    await phone.screenshot({ path: `${SHOTS}/own-phone.png`, fullPage: true });

    /* ---------- Who did it ---------- */
    await owner.goto(`${BASE}/app?date=${key(ago(5))}`);
    const card = owner.locator("li.card").filter({ hasText: "Bea" });
    await card.getByRole("button", { name: "Someone else did it" }).click();
    await card.getByLabel("Who did it").selectOption({ label: "Ben" });
    await card.getByRole("button", { name: "Save", exact: true }).click();
    check(await seen(card.getByText("Saved: Ben did this visit.")), "a past visit can go to someone else");
    await owner.screenshot({ path: `${SHOTS}/done-by.png`, fullPage: true });
    await owner.goto(`${BASE}/app?date=${key(ago(3))}`);
    const joint = owner.locator("li.card").filter({ hasText: "Gia" });
    await joint.waitFor();
    check((await joint.getByRole("button", { name: "Someone else did it" }).count()) === 0, "not one that several people did together");
    const classCard = owner.locator("li.card").filter({ hasText: "Ian" });
    await classCard.getByRole("button", { name: "Someone else did it" }).click();
    await classCard.getByLabel("Who did it").selectOption({ label: "Ana" });
    await classCard.getByRole("button", { name: "Save", exact: true }).click();
    await seen(classCard.getByText("Saved: Ana did this visit."));
    check((await sql`select count(*)::int n from bookings where service_id = ${yoga} and staff_id = ${ana}`)[0].n === 3, "a class goes as a whole");
    await owner.goto(`${BASE}/app?date=${key(new Date(Date.now() + 2 * DAY))}`);
    await owner.locator("li.card").first().waitFor();
    check((await owner.getByRole("button", { name: "Someone else did it" }).count()) === 0, "a coming visit has no such button");
    await owner.goto(`${BASE}/app/commission${period}`);
    // Ana: 40% and 50% of £50, half of £25, and half of the class's £30. Ben: £10 for the colour and for the visit together.
    check((await text(row("Ana"))).includes("£72.50") && (await text(row("Ben"))).includes("£20.00"), `the report follows: ${await text(row("Ana"))} / ${await text(row("Ben"))}`);

    const small = await signedIn(team.owner, "owner on a phone", devices["iPhone 13"]);
    await small.goto(`${BASE}/app/commission${period}`);
    await small.getByTestId("commission-rate").first().waitFor();
    await small.getByText("Change", { exact: true }).first().click();
    await small.getByRole("button", { name: "Add a service" }).first().click();
    check(await fits(small), "the page fits a phone, with a form open");
    await small.screenshot({ path: `${SHOTS}/phone.png`, fullPage: true });

    /* ---------- Whose is it, and which plan ---------- */
    const other = await business("other", "business");
    await other.staff("Zed");
    const stranger = await signedIn(other.owner, "stranger");
    await stranger.goto(`${BASE}/app/commission${period}`);
    const zed = await seen(stranger.getByTestId("commission-rate"));
    const theirs = await text(stranger.locator("main"));
    check(zed && theirs.includes("Zed") && !/\b(Ana|Ben|Cara)\b/.test(theirs), `another business sees only its own people: ${theirs}`);
    const pro = await business("pro", "starter");
    const proOwner = await signedIn(pro.owner, "pro");
    await proOwner.goto(`${BASE}/app/commission`);
    check(await seen(proOwner.getByText("Commission for your team")), "on Pro the page says it comes with Team");
    check((await proOwner.context().request.get(`${BASE}/app/commission/export`)).status() === 403, "and there's no file");
    const data = await (await owner.context().request.get(`${BASE}/app/settings/export`)).json();
    check(data.commission.length === 3 && data.commission[0].person === "Ana", "the rates are in the workspace's export");
  } catch (e) {
    errors.push(`${e.name}: ${e.message}`.slice(0, 900));
    console.log(e.stack?.split("\n").filter((l) => l.includes("e2e-")).join("\n"));
  }
  await browser.close();
  await sql.end();
  if (errors.length) {
    console.log(`\n${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nAll commission checks passed.");
})();
