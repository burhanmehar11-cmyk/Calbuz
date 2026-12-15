/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end: a clinic connects its own WhatsApp Business app number (Meta's
 * Embedded Signup, simulated), clinic queue messages switch to that number once
 * its templates are approved, and the webhooks for STOP replies, template
 * reviews and a disconnect in the app are handled. Run against a LOCAL
 * database and a server started with the mocks:
 *   INTEGRATIONS_MOCK=1 INTEGRATIONS_KEY=… INTEGRATIONS_MOCK_FILE=mock.jsonl WHATSAPP_MOCK=1 \
 *   WHATSAPP_MOCK_OUTBOX=wa.jsonl WHATSAPP_APP_SECRET=e2e-secret CRON_SECRET=e2e-cron npm start
 *   INTEGRATIONS_MOCK_FILE=mock.jsonl WHATSAPP_MOCK_OUTBOX=wa.jsonl WHATSAPP_APP_SECRET=e2e-secret \
 *   CRON_SECRET=e2e-cron npm run test:e2e:whatsapp-connect
 */
require("dotenv/config");
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const OUTBOX = process.env.WHATSAPP_MOCK_OUTBOX;
const MOCK_FILE = process.env.INTEGRATIONS_MOCK_FILE;
const APP_SECRET = process.env.WHATSAPP_APP_SECRET || "e2e-secret";
const SHOTS = (process.env.SHOTS_DIR || "e2e-shots") + "/whatsapp-connect";
fs.mkdirSync(SHOTS, { recursive: true });
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!OUTBOX || !MOCK_FILE) {
  console.error("Set WHATSAPP_MOCK_OUTBOX and INTEGRATIONS_MOCK_FILE to the files the server writes.");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const errors = [];
const check = (cond, msg) => { if (!cond) { errors.push(msg); console.log("FAIL:", msg); } else console.log("ok:", msg); };
const seen = (loc, timeout = 8000) => loc.first().waitFor({ timeout }).then(() => true, () => false);
const until = async (fn, timeout = 10000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
};
const lines = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

async function webhook(body) {
  const raw = JSON.stringify(body);
  const sig = "sha256=" + crypto.createHmac("sha256", APP_SECRET).update(raw).digest("hex");
  return fetch(`${BASE}/api/whatsapp/webhook`, { method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": sig }, body: raw });
}

(async () => {
  const stamp = Date.now().toString(36);
  const tz = "Asia/Karachi";
  const local = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  const [h, m] = local.split(":").map(Number);
  const mins = Math.max(30, Math.min(23 * 60 + 30, Math.floor((h * 60 + m) / 5) * 5));
  const hhmm = (x) => `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;

  /* ---------- A Team clinic with the queue on ---------- */
  const [user] = await sql`insert into users (email, name, tour_done_at) values (${`wa.${stamp}@example.com`}, 'Dr Wa', now()) returning id`;
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, whatsapp_number, timezone, country, currency, min_notice_minutes, slot_increment_minutes, friday_break_enabled, booking_window_days, clinic_queue_enabled)
    values ('business', ${user.id}, ${`e2e-wa-${stamp}`}, 'Noor Clinic', '+923001234567', ${tz}, 'PK', 'PKR', 0, 5, false, 60, true) returning id`;
  for (let d = 0; d < 7; d++) await sql`insert into weekly_hours (business_id, weekday, start_minute, end_minute) values (${biz.id}, ${d}, 0, 1440)`;
  const [doc] = await sql`insert into staff (business_id, name) values (${biz.id}, 'Dr Noor') returning id`;
  const [svc] = await sql`insert into services (business_id, slug, name, kind, duration_minutes, price_minor, deposit_minor)
    values (${biz.id}, 'consultation', 'Consultation', 'one_on_one', 10, 0, 0) returning id`;
  await sql`insert into service_staff (service_id, staff_id) values (${svc.id}, ${doc.id})`;
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method)
            values (${crypto.createHash("sha256").update(token).digest("hex")}, ${user.id}, now() + interval '1 day', 'password')`;

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: tz });
  await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push("pageerror: " + e.message));

  /* ---------- Connect from Integrations ---------- */
  await p.goto(BASE + "/app/integrations");
  const card = p.locator("li").filter({ has: p.getByRole("heading", { name: "WhatsApp Business app" }) });
  check(await seen(card.getByText("Not connected")), "WhatsApp Business app card shows Not connected");
  await p.screenshot({ path: SHOTS + "/01-card.png" });
  await card.getByTestId("wa-connect").click();
  check(await seen(card.getByTestId("wa-own")), "the card switches to the connected number");
  const [conn] = await sql`select * from integration_connections where business_id = ${biz.id} and provider = 'whatsapp'`;
  check(!!conn && conn.status === "active", "connection saved");
  check(conn && conn.access_token_enc && !conn.access_token_enc.includes("mock-token"), "business token stored sealed");
  check(conn && Object.keys(conn.settings.templates || {}).length === 4, "four templates created on the account");
  check(lines(MOCK_FILE).some((l) => l.type === "whatsapp_connect" && l.phoneNumberId === conn?.external_account_id && l.steps.includes("history")), "token exchange, webhooks and both syncs ran");
  await p.reload();
  check(await seen(card.getByText("In use")), "card shows In use after reload");
  check(await seen(card.getByText("Templates approved: 0 of 4")), "templates shown as waiting for approval");
  await p.screenshot({ path: SHOTS + "/02-connected.png" });

  /* ---------- Walk-in while templates are pending: CalBuz's number sends ---------- */
  async function walkIn(name, phone, time) {
    await p.goto(BASE + "/app/bookings/new");
    await p.getByLabel("Client name").fill(name);
    await p.getByLabel("Mobile number").fill(phone);
    await p.getByLabel("Service").selectOption(svc.id);
    await p.getByLabel("Time").fill(time);
    await p.getByRole("checkbox", { name: /Patient agreed to WhatsApp updates/ }).check();
    await p.getByRole("button", { name: "Book it" }).click();
    await p.waitForURL("**/app?date=**", { timeout: 15000 });
    const [b] = await sql`select b.* from bookings b join clients c on c.id = b.client_id where b.business_id = ${biz.id} and c.name = ${name}`;
    return b;
  }
  const first = await walkIn("Patient One", "0300 2000001", hhmm(mins));
  const ticketFrom = async (b) => {
    let row;
    await until(() => (row = lines(OUTBOX).find((l) => l.kind === "queue_ticket" && l.buttonUrlSuffix === `b/${b.manage_token}`)));
    return row?.from;
  };
  check((await ticketFrom(first)) === "platform", "while templates are in review, the ticket goes from CalBuz's number");

  /* ---------- Approved: the clinic's own number sends ---------- */
  await p.goto(BASE + "/app/integrations");
  await card.getByRole("button", { name: "Check approval" }).click();
  check(await seen(card.getByText("Templates approved: 4 of 4")), "Check approval picks up Meta's approval");
  const second = await walkIn("Patient Two", "0300 2000002", hhmm(mins - 15));
  check((await ticketFrom(second)) === conn.external_account_id, "after approval, the ticket goes from the clinic's own number");
  const [job] = await sql`select * from message_jobs where booking_id = ${second.id} and kind = 'queue_ticket'`;
  check(job?.status === "sent", "ticket job marked sent");

  /* ---------- Webhooks to the clinic's number ---------- */
  const meta = { display_phone_number: "15550100", phone_number_id: conn.external_account_id };
  let res = await webhook({ entry: [{ id: conn.settings.wabaId, changes: [{ field: "messages", value: { metadata: meta, messages: [{ from: "923002000002", type: "text", text: { body: "STOP" } }] } }] }] });
  check(res.ok, "STOP webhook accepted");
  const opt = await sql`select business_id from whatsapp_opt_outs where phone = '+923002000002' and (business_id = ${biz.id} or business_id is null)`;
  check(opt.length === 1 && opt[0].business_id === biz.id, "STOP to the clinic's own number opts out of that clinic only");

  res = await webhook({ entry: [{ id: conn.settings.wabaId, changes: [{ field: "message_template_status_update", value: { event: "REJECTED", message_template_name: "calbuz_turn_alert" } }] }] });
  check(res.ok, "template status webhook accepted");
  const [afterReview] = await sql`select settings from integration_connections where id = ${conn.id}`;
  check(afterReview.settings.templates.calbuz_turn_alert === "REJECTED", "template review status updated from the webhook");

  res = await webhook({ entry: [{ id: conn.settings.wabaId, changes: [{ field: "history", value: { metadata: meta, history: [{ threads: [] }] } }] }] });
  check(res.ok, "history webhook acknowledged");

  res = await webhook({ entry: [{ id: conn.settings.wabaId, changes: [{ field: "account_update", value: { event: "PARTNER_REMOVED" } }] }] });
  check(res.ok, "account_update webhook accepted");
  const [removed] = await sql`select status, access_token_enc from integration_connections where id = ${conn.id}`;
  check(removed.status === "error" && removed.access_token_enc === null, "disconnect in the app marks the connection and drops the token");
  await p.goto(BASE + "/app/integrations");
  check(await seen(card.getByText("Disconnected in WhatsApp")), "card says it was disconnected in WhatsApp");
  check(await seen(card.getByRole("button", { name: "Reconnect WhatsApp" })), "card offers Reconnect");
  await p.screenshot({ path: SHOTS + "/03-removed.png" });
  await p.goto(BASE + "/app/queue");
  check(await seen(p.getByText("WhatsApp disconnected")), "desk warns that WhatsApp was disconnected");

  /* ---------- Reconnect, then disconnect from CalBuz ---------- */
  await p.goto(BASE + "/app/integrations");
  await card.getByRole("button", { name: "Reconnect WhatsApp" }).click();
  check(await seen(card.getByText("Templates approved: 0 of 4")), "reconnect works");
  check((await sql`select count(*)::int n from integration_connections where business_id = ${biz.id} and provider = 'whatsapp'`)[0].n === 1, "one WhatsApp number per business");
  await p.reload();
  p.once("dialog", (d) => d.accept());
  await card.getByRole("button", { name: "Disconnect" }).click();
  check(await until(async () => (await sql`select count(*)::int n from integration_connections where business_id = ${biz.id} and provider = 'whatsapp'`)[0].n === 0), "Disconnect removes the connection");

  await browser.close();
  await sql.end();
  console.log(errors.length ? `\n${errors.length} problem(s):\n- ${errors.join("\n- ")}` : "\nALL GOOD");
  process.exit(errors.length ? 1 : 0);
})().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
