/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for client reviews, against a running server on a LOCAL database. Emails are read from its log.
 *
 *   npm run build
 *   CRON_SECRET=e2e-cron npm start > /tmp/server.log 2>&1
 *   SERVER_LOG=/tmp/server.log CRON_SECRET=e2e-cron BASE_URL=http://localhost:3000 npm run test:e2e:reviews
 *
 * Screenshots go to ./e2e-shots/reviews (or $SHOTS_DIR/reviews).
 */
require("dotenv/config");
const { chromium, devices } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SERVER_LOG = process.env.SERVER_LOG;
const CRON = process.env.CRON_SECRET;
const SHOTS = `${process.env.SHOTS_DIR || "e2e-shots"}/reviews`;
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!CRON || !SERVER_LOG) {
  console.error("Set CRON_SECRET and SERVER_LOG.");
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
const mails = (to) =>
  fs
    .readFileSync(SERVER_LOG, "utf8")
    .split("[email] to=")
    .slice(1)
    .filter((m) => m.startsWith(`${to} `))
    .map((m) => ({ subject: (m.match(/subject="([^"]*)"/) || [])[1], text: m.slice(0, 2500) }));
const got = (to, subject) => until(() => mails(to).filter((m) => m.subject?.startsWith(subject)).at(-1));

(async () => {
  const stamp = Date.now().toString(36);
  const token = () => crypto.randomBytes(18).toString("base64url");
  const hours = (n) => new Date(Date.now() + n * 3600_000);
  const mail = (name) => `${name.toLowerCase()}.${stamp}@example.com`;

  async function business(name, plan, more = {}) {
    const [user] = await sql`insert into users (email, name) values (${mail(`owner-${name}`)}, 'Owner Review') returning id`;
    const row = {
      plan, owner_id: user.id, slug: `e2e-review-${name}-${stamp}`, name: "Corner Studio", timezone: "UTC", country: "GB", currency: "GBP", contact_mode: "email",
      whatsapp_number: "+447400123456", ...more, reviews: more.reviews ? sql.json(more.reviews) : null, follow_up_email: more.follow_up_email ? sql.json(more.follow_up_email) : null,
    };
    const [b] = await sql`insert into businesses ${sql(row)} returning id`;
    const [s] = await sql`insert into services (business_id, slug, name, duration_minutes, price_minor) values (${b.id}, 'cut', 'Cut', 60, 5000) returning id`;
    /** A visit that ended `ago` hours ago. The same name is the same client. */
    const visit = async (who, ago = 2, over = {}) => {
      const known = await sql`select id from clients where business_id = ${b.id} and email = ${mail(who.split(" ")[0])}`;
      const client = known[0]?.id ?? (await sql`insert into clients (business_id, name, email, phone) values (${b.id}, ${who}, ${mail(who.split(" ")[0])}, ${who === "Hal" ? "+447400123457" : null}) returning id`)[0].id;
      const bk = {
        business_id: b.id, service_id: s.id, client_id: client, manage_token: token(), start_at: hours(-ago - 1), end_at: hours(-ago), status: "confirmed", source: "online",
        confirmation_email_at: new Date(), owner_notified_at: new Date(), ...over,
      };
      const [{ code }] = await sql`select coalesce(max(code), 1000) + 1 as code from bookings where business_id = ${b.id}`;
      const [saved] = await sql`insert into bookings ${sql({ ...bk, code })} returning id`;
      return { id: saved.id, code, page: `${BASE}/b/${bk.manage_token}`, mail: mail(who.split(" ")[0]) };
    };
    const review = async (bookingId) => (await sql`select * from reviews where booking_id = ${bookingId}`)[0];
    return { id: b.id, slug: row.slug, url: `${BASE}/${row.slug}`, owner: user.id, ownerMail: mail(`owner-${name}`), visit, review };
  }
  const ON = { checkFirst: false, ask: true, link: null };

  const browser = await chromium.launch();
  const watch = (page, who) => {
    page.setDefaultTimeout(12000);
    page.on("dialog", (d) => d.accept());
    page.on("pageerror", (e) => errors.push(`${who} pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
    return page;
  };
  const visitor = async (who) => watch(await (await browser.newContext({ timezoneId: "UTC", ...devices["iPhone 13"] })).newPage(), who);
  async function signedIn(userId) {
    const secret = crypto.randomBytes(32).toString("base64url");
    await sql`insert into sessions (id, user_id, expires_at, auth_method) values (${crypto.createHash("sha256").update(secret).digest("hex")}, ${userId}, now() + interval '1 day', 'password')`;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "UTC" });
    await ctx.addCookies([{ name: "calbuz_session", value: secret, url: BASE, httpOnly: true, sameSite: "Lax" }]);
    return watch(await ctx.newPage(), "owner");
  }
  const cron = async (now) => {
    const r = await fetch(`${BASE}/api/cron/reminders${now ? `?now=${now.toISOString()}` : ""}`, { headers: { authorization: `Bearer ${CRON}` } });
    if (!r.ok) errors.push(`the daily job answered ${r.status}`);
    return r.json();
  };
  const asked = (to) => mails(to).filter((m) => /^How was your visit/.test(m.subject || "")).length;
  /** Picks stars, writes something and sends it. */
  async function say(page, stars, words, name) {
    const form = page.getByTestId("review-form");
    await form.waitFor();
    await form.locator("label").filter({ has: page.locator(`input[value="${stars}"]`) }).click();
    if (words !== undefined) await form.getByLabel(/What would you tell others/).fill(words);
    if (name) await form.getByLabel("Name shown with it").fill(name);
    await form.getByRole("button", { name: /Send review|Save changes/ }).click();
    await page.getByTestId("own-review").waitFor();
  }
  const row = (page, name) => page.getByTestId("review-row").filter({ hasText: name });

  try {
    /* ---------- The owner turns them on ---------- */
    const pro = await business("pro", "starter");
    const ann = await pro.visit("Ann Baker");
    const p = await visitor("client");
    await p.goto(ann.page);
    await p.getByText("Cut").first().waitFor();
    check((await p.getByTestId("review-form").count()) === 0, "without reviews turned on, clients aren't asked");
    const owner = await signedIn(pro.owner);
    await owner.goto(`${BASE}/app/reviews`);
    await owner.getByRole("button", { name: "Turn on reviews" }).click();
    await owner.getByTestId("review-settings").waitFor();
    const settings = async () => (await sql`select reviews from businesses where id = ${pro.id}`)[0].reviews;
    const at0 = await settings();
    check(at0?.checkFirst === false && at0.ask === true && at0.link === null, "one click turns them on, shown right away and asked for by email");
    check(await seen(owner.getByText(/^No reviews yet\./)), "the list says there are none yet");
    await owner.getByLabel(/Your page on Google/).fill("http://example.com/x");
    await owner.getByRole("button", { name: "Save", exact: true }).click();
    check(await seen(owner.getByText("Enter the whole link to your page")), "a link that isn't safe is refused");
    check((await owner.getByLabel(/Your page on Google/).inputValue()) === "http://example.com/x", "and what was typed stays");
    await owner.getByLabel(/Your page on Google/).fill("https://g.page/r/abc123/review");
    await owner.getByRole("button", { name: "Save", exact: true }).click();
    check(await until(async () => (await settings()).link === "https://g.page/r/abc123/review"), "a link to a Google page is saved");

    /* ---------- A client writes one ---------- */
    await p.goto(ann.page);
    const form = p.getByTestId("review-form");
    await form.waitFor();
    check((await form.getByLabel("Name shown with it").inputValue()) === "Ann B.", "the form suggests a first name and an initial");
    await form.getByLabel(/What would you tell others/).fill("Lovely cut.\n<b>Not bold</b> https://spam.example");
    await form.getByRole("button", { name: "Send review" }).click();
    check(await seen(form.getByText("Choose from one to five stars.")), "stars are needed");
    check((await form.getByLabel(/What would you tell others/).inputValue()).startsWith("Lovely cut."), "and the words stay");
    await form.scrollIntoViewIfNeeded();
    await p.screenshot({ path: `${SHOTS}/form-phone.png`, fullPage: true });
    await say(p, 4);
    const first = await pro.review(ann.id);
    check(first.rating === 4 && first.status === "shown" && first.name === "Ann B." && first.body.includes("\n<b>"), "the review is saved and shown");
    const own = p.getByTestId("own-review");
    check((await own.innerText()).includes("<b>Not bold</b>") && (await own.getByRole("link", { name: /spam/ }).count()) === 0, "their page shows it as plain text");
    check(await seen(own.getByText("Would you say it on Google too?")), "and offers to say it on Google too");
    check((await own.getByRole("link", { name: "Open Google" }).getAttribute("href")) === "https://g.page/r/abc123/review", "with the owner's link");
    await p.screenshot({ path: `${SHOTS}/own-phone.png`, fullPage: true });
    const told = await got(pro.ownerMail, "New review: ★★★★☆ from Ann B.");
    check(told?.text.includes("Lovely cut.") && told.text.includes("/app/reviews"), "the owner hears by email");
    const bell = await sql`select title, href from notifications where business_id = ${pro.id} and kind = 'review.new'`;
    check(bell.length === 1 && bell[0].href === "/app/reviews", "and in the app");

    /* ---------- What visitors see ---------- */
    const v = await visitor("visitor");
    await v.goto(pro.url);
    check((await v.getByTestId("rating-line").innerText()).replace(/\s+/g, " ").includes("4.0 · 1 review"), "the booking page has the stars at the top");
    const section = v.getByTestId("reviews");
    check((await section.innerText()).includes("Only people who had a booking here can leave one.") && (await section.getByTestId("review").innerText()).includes("Ann B."), "and the review further down, with where reviews come from");
    check(!(await v.content()).includes("aggregateRating"), "no star markup for search engines");
    await v.goto(`${pro.url}/cut`);
    await v.getByTestId("rating-line").click();
    await v.waitForURL("**#reviews");
    check(await seen(v.getByTestId("reviews")), "the service page has the stars too, and they lead to the reviews");

    /* ---------- The owner replies, hides and shows ---------- */
    await owner.goto(`${BASE}/app/reviews`);
    await row(owner, "Ann B.").getByText("Reply", { exact: true }).first().click();
    await owner.getByLabel("Your reply").fill("Thank you, Ann. See you soon!");
    await row(owner, "Ann B.").getByRole("button", { name: "Reply", exact: true }).click();
    check(await seen(row(owner, "Ann B.").getByText("You replied")), "a reply is saved");
    const answer = await got(ann.mail, "Corner Studio replied to your review");
    check(answer?.text.includes("Thank you, Ann. See you soon!") && answer.text.includes(ann.page.split("/b/")[1]), "its writer gets it by email, with a link to their page");
    check(answer && !/calbuz/i.test(answer.text.replace(/https?:\/\/\S+/g, "")), "without CalBuz's name on a paid plan");
    await v.goto(pro.url);
    check((await v.getByTestId("review").innerText()).includes("Corner Studio replied"), "and visitors see it");
    await v.getByTestId("reviews").scrollIntoViewIfNeeded();
    await v.screenshot({ path: `${SHOTS}/public-phone.png`, fullPage: true });
    await row(owner, "Ann B.").getByRole("button", { name: "Hide it" }).click();
    check(await until(async () => (await pro.review(ann.id)).status === "hidden"), "the owner can hide a review");
    await v.goto(pro.url);
    await v.getByTestId("reviews").waitFor();
    check((await v.getByTestId("review").count()) === 0 && (await v.getByTestId("reviews").innerText()).includes("1 isn’t shown, but it counts in the stars."), "a hidden one still counts, and the page says so");
    await p.goto(ann.page);
    check(await seen(p.getByText("Corner Studio doesn’t show it on its page.")), "its writer can see that too");

    /* ---------- The client changes it ---------- */
    await p.getByRole("button", { name: "Change it" }).click();
    await say(p, 2, "Changed my mind.");
    const changed = await pro.review(ann.id);
    check(changed.rating === 2 && changed.body === "Changed my mind." && changed.status === "hidden" && changed.reply, "a change keeps it hidden, with the reply");
    await owner.reload();
    await row(owner, "Ann B.").getByRole("button", { name: "Show it" }).click();
    check(await until(async () => (await pro.review(ann.id)).status === "shown"), "the owner can show it again");
    check(mails(pro.ownerMail).filter((m) => m.subject?.startsWith("New review")).length === 1, "a change sends no second email");

    /* ---------- Checked first ---------- */
    await owner.getByLabel("After I’ve checked it").check();
    await owner.getByRole("button", { name: "Save", exact: true }).click();
    await until(async () => (await settings()).checkFirst);
    const bob = await pro.visit("Bob");
    await p.goto(bob.page);
    check(await seen(p.getByText("Corner Studio looks at reviews before they show")), "clients are told when reviews are checked first");
    await say(p, 5, "Great!");
    check((await pro.review(bob.id)).status === "new", "then a new one waits");
    check((await got(pro.ownerMail, "New review: ★★★★★ from Bob"))?.text.includes("It isn't on your booking page yet."), "and the owner's email says so");
    await owner.goto(`${BASE}/app/reviews`);
    await owner.getByTestId("review-row").first().waitFor();
    check((await owner.getByTestId("review-row").first().innerText()).includes("Check it"), "the ones to check are on top");
    await owner.screenshot({ path: `${SHOTS}/owner-desktop.png`, fullPage: true });
    await row(owner, "Bob").getByRole("button", { name: "Show it" }).click();
    check(await until(async () => (await pro.review(bob.id)).status === "shown"), "one click shows it");
    const cat = await pro.visit("Cat");
    await p.goto(cat.page);
    await say(p, 5);
    await row(owner, "Cat").waitFor({ timeout: 100 }).catch(() => owner.reload());
    await row(owner, "Cat").getByRole("button", { name: "Show it" }).click();
    await until(async () => (await pro.review(cat.id)).status === "shown");
    await v.goto(pro.url);
    const all = await v.getByTestId("reviews").innerText();
    check(all.includes("from 3 reviews") && all.includes("1 gave stars without words.") && (await v.getByTestId("review").count()) === 2 && /4\.0/.test(all), "the average counts all three");

    /* ---------- Who can't ---------- */
    const none = [
      await pro.visit("Nina", 2, { attendance: "no_show" }), await pro.visit("Carl", 2, { status: "cancelled" }),
      await pro.visit("Ivy", 2, { source: "imported" }), await pro.visit("Fred", -5), await pro.visit("Olga", 91 * 24),
    ];
    let forms = 0;
    for (const n of none) {
      await p.goto(n.page);
      await p.getByText("Cut").first().waitFor();
      forms += await p.getByTestId("review-form").count();
    }
    check(forms === 0, "no form for no-shows, cancelled, imported, coming or old visits");

    /* ---------- Asking by email ---------- */
    const [dora] = [await pro.visit("Dora", 5), await pro.visit("Dora", 30)];
    const ran = await cron();
    check(ran.reviewRequests === 1 && asked(dora.mail) === 1, "two visits in a few days are asked about once");
    const ask = mails(dora.mail).find((m) => /^How was your visit to Corner Studio/.test(m.subject || ""));
    check(ask?.text.includes(`${dora.page.split("/b/")[1]}#review`) && ask.text.includes("Leave a review"), "the email leads to the form");
    check([ann.mail, bob.mail, ...none.map((n) => n.mail)].every((m) => asked(m) === 0), "people who already left one, or can't, aren't asked");
    await cron();
    check(asked(dora.mail) === 1, "the next day doesn't ask again");
    await pro.visit("Dora", -40 * 24);
    await cron(hours(40 * 24 + 3));
    check(asked(dora.mail) === 1, "nor does another visit within 90 days");
    await pro.visit("Dora", -95 * 24);
    await pro.visit("Ann Baker", -95 * 24);
    await cron(hours(95 * 24 + 3));
    check(asked(dora.mail) === 2 && asked(ann.mail) === 0, "a visit after that does, unless they left a review this year");
    await p.goto(`${dora.page}#review`);
    await say(p, 5, "Always good.");

    /* ---------- With a follow-up email, one email does both ---------- */
    const both = await business("both", "starter", { reviews: ON, follow_up_email: { minutesAfter: 120 } });
    const eve = await both.visit("Eve", 3);
    await cron();
    const thanks = mails(eve.mail);
    check(thanks.length === 1 && /^Thank you from/.test(thanks[0].subject) && thanks[0].text.includes(`${eve.page.split("/b/")[1]}#review`) && thanks[0].text.includes("Book again"), "the follow-up email asks for the review and keeps Book again");
    const quiet = await business("quiet", "starter", { reviews: { ...ON, ask: false } });
    const gil = await quiet.visit("Gil", 3);
    await cron();
    check(mails(gil.mail).length === 0, "no email when the owner doesn't want to ask");

    /* ---------- WhatsApp, the export, and deleting ---------- */
    await quiet.visit("Hal", 3);
    const qOwner = await signedIn(quiet.owner);
    await qOwner.goto(`${BASE}/app/bookings?view=past`);
    const wa = qOwner.locator('a:has-text("Ask for a review")').first();
    await qOwner.getByText("Hal").first().waitFor();
    if (!(await wa.isVisible())) await qOwner.getByText("Hal").first().click();
    const text = decodeURIComponent(((await wa.getAttribute("href")) || "").replace(/\+/g, " "));
    check(/wa\.me\/447400123457/.test(text) && text.includes("Leave a review here:") && /\/b\/[\w-]+#review/.test(text), "a past visit has a WhatsApp message asking for one");
    const file = await (await owner.request.get(`${BASE}/app/settings/export`)).json();
    check(file.reviews.length === 4 && file.reviews.some((r) => r.reply === "Thank you, Ann. See you soon!"), "the export has the reviews");
    await p.goto(bob.page);
    await p.getByRole("button", { name: "Delete it" }).click();
    check((await seen(p.getByTestId("review-form"))) && !(await pro.review(bob.id)), "a client can delete theirs");
    await say(p, 3, "Again.");
    check(mails(pro.ownerMail).filter((m) => /from Bob/.test(m.subject || "")).length === 1, "writing it again sends no second email");

    /* ---------- Off, and Free ---------- */
    await owner.goto(`${BASE}/app/reviews`);
    await owner.getByRole("button", { name: "Turn off reviews" }).click();
    await owner.getByTestId("reviews-off").waitFor();
    await v.goto(pro.url);
    await v.getByTestId("service-list").waitFor();
    check((await v.getByTestId("reviews").count()) === 0 && (await v.getByTestId("rating-line").count()) === 0, "turned off, the page shows none");
    await p.goto(ann.page);
    check((await seen(p.getByText("Corner Studio doesn’t show reviews right now."))) && (await p.getByRole("button", { name: "Change it" }).count()) === 0 && (await p.getByRole("button", { name: "Delete it" }).count()) === 1, "clients can still delete theirs");
    const free = await business("free", "free", { reviews: ON });
    const zoe = await free.visit("Zoe", 3);
    await sql`insert into reviews (business_id, booking_id, rating, body, name, status) values (${free.id}, ${(await free.visit("Yan", 50)).id}, 5, 'From before', 'Yan', 'shown')`;
    await cron();
    await v.goto(free.url);
    await v.getByTestId("service-list").waitFor();
    check((await v.getByTestId("reviews").count()) === 0 && mails(zoe.mail).length === 0, "on Free nothing shows and nobody is asked");
    const freeOwner = await signedIn(free.owner);
    await freeOwner.goto(`${BASE}/app/reviews`);
    check(await seen(freeOwner.getByText("Available on Pro and Team.")), "the owner sees that reviews come with Pro");
  } catch (err) {
    errors.push(`stopped: ${err.stack || err}`);
  } finally {
    await browser.close();
    await sql.end();
  }
  console.log(errors.length ? `\n${errors.length} PROBLEM(S):\n${errors.join("\n")}` : "\nALL GOOD");
  process.exit(errors.length ? 1 : 0);
})();
