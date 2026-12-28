/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end test for the AI features, with the model replaced by src/server/ai/mock.ts (AI_MOCK=1 on
 * the server): the booking page's assistant, its settings and limits, and "Write with AI".
 * Runs against a server on a LOCAL database, with INTEGRATIONS_MOCK_FILE shared by both:
 *
 *   BASE_URL=http://localhost:3000 INTEGRATIONS_MOCK_FILE=... npm run test:e2e:ai
 *
 * PLAIN_URL, when set, is a second server without the AI features.
 */
require("dotenv/config");
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const MOCK = process.env.INTEGRATIONS_MOCK_FILE;
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/ai";
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!MOCK) {
  console.error("Set INTEGRATIONS_MOCK_FILE to the server's mock file.");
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
async function until(fn, timeout = 10000, every = 200) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}
/** Everything the server sent to the "model". */
const sent = () =>
  fs.readFileSync(MOCK, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.type === "ai").map((l) => ({ kind: l.kind, data: JSON.parse(l.data) }));

(async () => {
  const stamp = Date.now().toString(36);
  const [user] = await sql`insert into users (email, name) values (${`owner.ai.${stamp}@example.com`}, 'Owner AI') returning id`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;
  const slug = `e2e-ai-${stamp}`;
  // A business in Karachi and, further down, a visitor in London.
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency, contact_mode, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days)
    values ('starter', ${user.id}, ${slug}, 'Glow Room', 'Asia/Karachi', 'PK', 'PKR', 'email', 0, 60, false, 30) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 600, 1260)`;
  const [cut] = await sql`insert into services (business_id, slug, name, kind, duration_minutes, price_minor, description, sort_order)
    values (${biz.id}, 'haircut', 'Haircut', 'one_on_one', 60, 250000, 'Cut and finish.', 1) returning id`;
  await sql`insert into services (business_id, slug, name, kind, duration_minutes, price_minor, sort_order) values (${biz.id}, 'colour', 'Colour', 'one_on_one', 120, 900000, 2)`;
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  // One client is already booked tomorrow at 5 PM in Karachi (noon UTC), so that time must not be offered.
  const [client] = await sql`insert into clients (business_id, name, email) values (${biz.id}, 'Private Client', ${`private.${stamp}@example.com`}) returning id`;
  await sql`insert into bookings (business_id, service_id, client_id, manage_token, code, start_at, end_at, status)
    values (${biz.id}, ${cut.id}, ${client.id}, ${crypto.randomBytes(16).toString("base64url")}, 1001, ${tomorrow + "T12:00:00Z"}, ${tomorrow + "T13:00:00Z"}, 'confirmed')`;

  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const watch = (pg, who) => {
    pg.on("pageerror", (e) => errors.push(`${who} pageerror: ${e.message}`));
    pg.on("console", (m) => {
      if (m.type() === "error" && !/404|403|Failed to load resource/.test(m.text())) errors.push(`${who} console: ${m.text()}`);
    });
  };
  const ownerCtx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "Asia/Karachi" });
  await ownerCtx.addCookies([{ name: "calbuz_session", value: token, url: BASE }]);
  const owner = await ownerCtx.newPage();
  watch(owner, "owner");
  const visitorCtx = await browser.newContext({
    viewport: { width: 390, height: 844 }, timezoneId: "Europe/London", locale: "en-GB", extraHTTPHeaders: { "x-forwarded-for": "203.0.113.7" },
  });
  const visitor = await visitorCtx.newPage();
  watch(visitor, "visitor");
  const card = visitor.getByTestId("assistant");
  const openPage = async () => {
    await visitor.goto(`${BASE}/${slug}`);
    await visitor.getByTestId("service-list").waitFor();
  };
  const ask = async (text) => {
    const answered = await card.getByText("Thinking…").count();
    if (answered) throw new Error("still answering");
    await card.getByLabel("Your question").fill(text);
    await card.getByLabel("Send").click();
    await card.getByText("Thinking…").waitFor({ timeout: 5000 }).catch(() => {});
    await until(async () => !(await card.getByText("Thinking…").count()));
  };
  const used = async (kind) => Number((await sql`select count(*) as n from ai_usage where business_id = ${biz.id} and kind = ${kind}`)[0].n);

  // ---- Settings
  await openPage();
  check(!(await card.count()), "off until the owner switches it on");
  await owner.goto(`${BASE}/app/settings`);
  await owner.getByRole("link", { name: "AI assistant" }).first().click();
  const settings = owner.getByTestId("assistant-form");
  await settings.waitFor();
  await settings.getByLabel(/Show the assistant/).check();
  await settings.getByLabel(/What else should it know/).fill("Parking is free behind the building.");
  await settings.getByRole("button", { name: "Save" }).click();
  check(await seen(owner.getByText("Saved. The assistant is on your booking page.")), "the owner turns it on and adds notes");
  await owner.screenshot({ path: `${SHOTS}/settings.png`, fullPage: true });

  // ---- Chat
  await openPage();
  check(await seen(card), "it shows on the booking page");
  await visitor.screenshot({ path: `${SHOTS}/chat-start.png`, fullPage: true });
  await ask("Is there parking?");
  check(await seen(card.getByText("Parking is free behind the building.")), "answers from the owner's notes");

  await ask("Is Haircut free tomorrow afternoon?");
  const times = card.getByTestId("assistant-times").last();
  check(await seen(times), "shows free times as buttons");
  const links = await times.getByRole("listitem").getByRole("link").evaluateAll((els) => els.map((a) => ({ text: a.textContent, href: a.getAttribute("href") })));
  const starts = links.map((l) => new URL(l.href, "http://x").searchParams.get("start"));
  const londonHour = (iso) => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Europe/London" }).format(new Date(iso)));
  const londonTime = (iso) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }).format(new Date(iso));
  check(starts.length > 0 && starts.every((s) => londonHour(s) >= 12), `only afternoon times in the visitor's zone (${links.map((l) => l.text).join(", ")})`);
  check(links.every((l, i) => l.text === londonTime(starts[i])), "times are written in the visitor's zone and clock");
  check(!starts.includes(`${tomorrow}T12:00:00.000Z`), "a time that is already booked isn't offered");
  const open = await (await fetch(`${BASE}/api/availability?b=${slug}&s=haircut&days=5`)).json();
  const real = new Set(open.days.flatMap((d) => d.slots.map((s) => s.start)));
  check(starts.every((s) => real.has(s)), "every time offered is really open");
  check(await seen(times.getByText("Shown in your time zone.")), "says whose time zone it is");
  await visitor.screenshot({ path: `${SHOTS}/chat-times.png`, fullPage: true });

  // What the model was sent: published facts and the chat, never the calendar.
  await ask("Thanks!");
  const last = sent().filter((s) => s.kind === "assistant" && s.data.business.name === "Glow Room").at(-1).data;
  const raw = JSON.stringify(last);
  check(last.services.length === 2 && last.services[0].price.includes("2,500"), "the model gets the services and prices");
  check(last.conversation.length === 5 && last.conversation[3].from === "you", "and the conversation so far");
  check(!starts.some((s) => raw.includes(s) || raw.includes(londonTime(s))) && !/T\d\d:\d\d/.test(raw), "but no free times");
  check(!raw.includes("Private Client") && !raw.includes("private.") && !/booked|busy/i.test(raw), "and no bookings or clients");

  // Pick a time: the booking form opens with it chosen.
  await times.getByRole("listitem").getByRole("link").first().click();
  await visitor.waitForURL(/\/haircut\?start=/);
  check(await seen(visitor.locator("form").filter({ has: visitor.getByLabel(/name/i) })), "choosing a time opens the booking form");
  check(await seen(visitor.getByText(links[0].text)), "with that time already picked");
  await visitor.goBack();
  check(await seen(card.getByText("Is there parking?")), "going back keeps the chat");

  await openPage();
  await ask("Haircut next year please");
  check(await seen(card.getByText("Haircut is full then.")) && (await seen(card.getByText("Next free times"))), "when nothing fits, it offers the next free times");
  await ask("Any times?");
  check(await seen(card.getByText("Which service would you like?")), "asks which service when it isn't clear");

  // ---- When the model fails
  const before = await used("assistant");
  await ask("mock:busy hello");
  check(await seen(card.getByText(/couldn't answer just now/)), "a failure shows a plain message");
  check((await card.getByLabel("Your question").inputValue()) === "mock:busy hello", "and gives the question back");
  check((await used("assistant")) === before, "a request that was never answered isn't counted");
  await ask("mock:broken hello");
  check(await seen(card.getByText(/couldn't answer just now/)), "a garbled answer is never shown");
  await ask("mock:declined hello");
  check(await seen(card.getByText(/can't help with that/)), "a declined question sends them to the business");

  // ---- Limits
  const [{ visitor: key }] = await sql`select visitor from ai_usage where business_id = ${biz.id} and kind = 'assistant' limit 1`;
  check(!!key && !key.includes("203"), "visitors are counted by a hash, not their address");
  const fill = async (n, who) => {
    for (let i = 0; i < n; i++) await sql`insert into ai_usage (business_id, kind, visitor) values (${biz.id}, 'assistant', ${who})`;
  };
  await fill(20, key);
  await openPage();
  await ask("Is there parking?");
  check(await seen(card.getByText(/all the questions we can take for now/)), "one visitor can't use up the allowance");
  check(await card.getByLabel("Your question").isDisabled(), "and the box closes");
  await sql`delete from ai_usage where business_id = ${biz.id}`;
  await fill(149, "someone-else");
  await openPage();
  await ask("Is there parking?");
  check(await seen(card.getByText("Parking is free behind the building.")), "the last reply of the month still comes");
  check((await sql`select 1 from notifications where business_id = ${biz.id} and kind = 'ai.limit'`).length === 1, "the owner is told the month's replies are used");
  await openPage();
  check(!(await card.count()), "then the assistant is hidden");
  await owner.goto(`${BASE}/app/settings/assistant`);
  check(await seen(owner.getByTestId("assistant-usage").getByText("150 of 150")), "settings show the month's use");
  await sql`delete from ai_usage where business_id = ${biz.id}`;

  // ---- Write with AI
  await owner.goto(`${BASE}/app/services/${cut.id}`);
  const box = owner.locator("#description");
  await owner.getByRole("button", { name: "Write with AI" }).click();
  const panel = owner.getByTestId("write-with-ai");
  await panel.getByLabel(/What should clients know/).fill("Includes a wash.");
  await owner.getByLabel("Name", { exact: true }).fill("Haircut and wash");
  await panel.getByRole("button", { name: "Write a draft" }).click();
  check(await seen(panel.getByText("A calm, unhurried Haircut and wash. Includes a wash.")), "writes a description from the form as it stands");
  check((await box.inputValue()) === "Cut and finish.", "without touching the owner's text");
  await panel.getByRole("button", { name: "Use this text" }).click();
  check((await box.inputValue()).startsWith("A calm"), "the owner puts it in");
  await panel.getByRole("button", { name: "Undo" }).click();
  check((await box.inputValue()) === "Cut and finish.", "and can undo it");
  await panel.getByRole("button", { name: "Use this text" }).click();
  check((await panel.getByRole("button", { name: "Add" }).count()) === 2, "suggests questions, leaving out an unusable one");
  await panel.getByRole("button", { name: "Add" }).nth(1).click();
  check(await seen(panel.getByText("Added")), "a suggested question can be added");
  await owner.screenshot({ path: `${SHOTS}/writer.png`, fullPage: true });
  await owner.getByRole("button", { name: "Save changes" }).click();
  const saved = await until(async () => {
    const [s] = await sql`select name, description, questions from services where id = ${cut.id}`;
    return s.questions?.length ? s : null;
  });
  check(saved?.description.startsWith("A calm") && saved.name === "Haircut and wash", "saving keeps the text");
  check(saved?.questions[0].label === "Have you visited before?" && saved.questions[0].options.join() === "Yes,No", "and the question with its choices");
  check((await used("write")) === 1, "one draft is counted");

  // ---- Free plan
  await sql`update businesses set plan = 'free' where id = ${biz.id}`;
  await openPage();
  check(!(await card.count()), "no assistant on the Free plan");
  await owner.goto(`${BASE}/app/settings/assistant`);
  check(await seen(owner.getByText("AI assistant for your booking page")) && !(await owner.getByTestId("assistant-form").count()), "settings explain it and offer Pro");
  await owner.goto(`${BASE}/app/services/${cut.id}`);
  check(await seen(owner.getByText("Let AI write it with Pro")), "so does the service editor");
  await sql`update businesses set plan = 'starter' where id = ${biz.id}`;

  // ---- A CalBuz without the AI features set up
  if (process.env.PLAIN_URL) {
    await visitor.goto(`${process.env.PLAIN_URL}/${slug}`);
    await visitor.getByTestId("service-list").waitFor();
    check(!(await card.count()), "nothing shows until AI is set up");
    await ownerCtx.addCookies([{ name: "calbuz_session", value: token, url: process.env.PLAIN_URL }]);
    await owner.goto(`${process.env.PLAIN_URL}/app/services/${cut.id}`);
    await box.waitFor();
    check(!(await owner.getByText("Write with AI").count()) && !(await owner.getByText("AI write it").count()), "not in the service editor");
    await owner.goto(`${process.env.PLAIN_URL}/app/settings`);
    // The live tabs, which mark the current one. Until they arrive the page shows Next's stored copy, and
    // that copy is shared by every server running from one build folder, whatever its settings.
    await owner.locator('nav[aria-label="Settings"] a[aria-current="page"]').waitFor();
    check(!(await owner.getByRole("link", { name: "AI assistant" }).count()), "nor in Settings");
  }

  await browser.close();
  await sql`delete from users where id = ${user.id}`;
  await sql.end();
  console.log(errors.length ? `\n${errors.length} PROBLEM(S):\n- ${errors.join("\n- ")}` : "\nALL GOOD");
  process.exit(errors.length ? 1 : 0);
})().catch(async (err) => {
  console.error(err);
  await sql.end().catch(() => {});
  process.exit(1);
});
