/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * End-to-end: CalBuz staff send a booking's WhatsApp reminder from the admin
 * booking page. Checks the confirm, the message in the mock outbox, the
 * 10-minute repeat guard, the booking history entry, and that a booking whose
 * client didn't agree to WhatsApp can't be messaged. Run against a LOCAL
 * database and a server started with WHATSAPP_MOCK=1 WHATSAPP_MOCK_OUTBOX=<file>
 * ADMIN_EMAILS=demo@calbuz.com:
 *   WHATSAPP_MOCK_OUTBOX=<file> npm run test:e2e:admin-reminder
 */
require("dotenv/config");
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const postgresModule = require("postgres");
const postgres = postgresModule.default ?? postgresModule;

const BASE = process.env.BASE_URL || "http://localhost:3000";
const OUTBOX = process.env.WHATSAPP_MOCK_OUTBOX;
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL || "")) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
if (!OUTBOX) {
  console.error("Set WHATSAPP_MOCK_OUTBOX to the file the server writes.");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const errors = [];
const check = (cond, msg) => { if (!cond) { errors.push(msg); console.log("FAIL:", msg); } else console.log("ok:", msg); };
const seen = (loc, timeout = 8000) => loc.first().waitFor({ timeout }).then(() => true, () => false);
const lines = () => (fs.existsSync(OUTBOX) ? fs.readFileSync(OUTBOX, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

(async () => {
  const stamp = Date.now().toString(36);
  const phone = "+92300" + String(Date.now()).slice(-7, -1) + "1";
  const [owner] = await sql`insert into users (email, name, tour_done_at) values (${`rem.${stamp}@example.com`}, 'Reminder Owner', now()) returning id`;
  const [biz] = await sql`
    insert into businesses (plan, owner_id, slug, name, timezone, country, currency)
    values ('starter', ${owner.id}, ${`e2e-rem-${stamp}`}, 'Reminder Clinic', 'Asia/Karachi', 'PK', 'PKR') returning id`;
  const [svc] = await sql`insert into services (business_id, slug, name, kind, duration_minutes, price_minor, deposit_minor)
    values (${biz.id}, 'checkup', 'Checkup', 'one_on_one', 30, 0, 0) returning id`;
  const [withConsent] = await sql`insert into clients (business_id, name, phone) values (${biz.id}, 'Ayesha', ${phone}) returning id`;
  const [noConsent] = await sql`insert into clients (business_id, name, phone) values (${biz.id}, 'Bilal', ${phone.replace(/.$/, "9")}) returning id`;
  const start = new Date(Date.now() + 2 * 86400_000);
  const end = new Date(start.getTime() + 30 * 60_000);
  const code = 7000 + Math.floor(Math.random() * 2000);
  const [b1] = await sql`insert into bookings (business_id, service_id, client_id, start_at, end_at, code, manage_token, status, reminder_consent)
    values (${biz.id}, ${svc.id}, ${withConsent.id}, ${start}, ${end}, ${code}, ${crypto.randomBytes(16).toString("hex")}, 'confirmed', true) returning id`;
  const [b2] = await sql`insert into bookings (business_id, service_id, client_id, start_at, end_at, code, manage_token, status, reminder_consent)
    values (${biz.id}, ${svc.id}, ${noConsent.id}, ${start}, ${end}, ${code + 1}, ${crypto.randomBytes(16).toString("hex")}, 'confirmed', false) returning id`;

  const token = crypto.randomBytes(32).toString("base64url");
  await sql`insert into sessions (id, user_id, expires_at, auth_method, verified_email)
    select ${crypto.createHash("sha256").update(token).digest("hex")}, id, now() + interval '1 hour', 'google', email from users where email = 'demo@calbuz.com'`;

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 950 } });
  await ctx.addCookies([{ name: "calbuz_session", value: token, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  let dialogs = 0;
  p.on("dialog", (d) => { dialogs++; d.accept(); });

  await p.goto(`${BASE}/admin/bookings/${b1.id}`);
  const box = p.getByTestId("whatsapp-reminder");
  const button = box.getByRole("button", { name: "Send WhatsApp reminder now" });
  check(await seen(button), "admin booking page shows the Send WhatsApp reminder now button");
  check(await button.isEnabled(), "button is enabled for a client who agreed to WhatsApp");

  const before = lines().length;
  await button.click();
  check(await seen(box.getByText("WhatsApp reminder sent.")), "staff see WhatsApp reminder sent.");
  check(dialogs === 1, "a confirm is asked before sending");
  const sent = lines().slice(before).filter((l) => l.to === phone);
  check(sent.length === 1 && sent[0].kind === "appointment_reminder", "one appointment reminder went to the client's number");
  check(sent[0]?.body?.[0] === "Reminder Clinic", "the message names the business");

  await button.click();
  check(await seen(box.getByText("A reminder was sent in the last 10 minutes")), "a second send within 10 minutes is refused");
  check(lines().slice(before).filter((l) => l.to === phone).length === 1, "no second message went out");

  await p.reload();
  check(await seen(p.getByText("WhatsApp reminder sent by CalBuz staff")), "booking history shows the staff reminder");
  const [ev] = await sql`select actor_type, result from activity_events where key = 'messaging.whatsapp_reminder_staff' and target_id = ${b1.id} and result = 'ok'`;
  check(ev?.actor_type === "staff", "the event records the staff member as the actor");

  await p.goto(`${BASE}/admin/bookings/${b2.id}`);
  const b2Button = p.getByTestId("whatsapp-reminder").getByRole("button", { name: "Send WhatsApp reminder now" });
  check(await seen(b2Button), "button shows for a client without consent too");
  check(await b2Button.isDisabled(), "but it is disabled");
  check(await seen(p.getByText("The client didn't agree to WhatsApp messages.")), "and says why");

  await browser.close();
  await sql`delete from businesses where id = ${biz.id}`.catch(() => {});
  await sql`delete from users where id = ${owner.id}`.catch(() => {});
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
