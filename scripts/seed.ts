/**
 * Seeds a demo business so the booking page and owner app have data.
 *   npm run db:seed
 * Log in as demo@calbuz.com / calbuz123. Public page: /glow-salon
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { createDb } from "../src/db/create";
import { resolveDatabaseUrl } from "../src/db/url";
import {
  bookings,
  businesses,
  clients,
  services,
  serviceStaff,
  staff,
  users,
} from "../src/db/schema";
import { setupBusinessDefaults } from "../src/db/defaults";
import { hashPassword, randomToken } from "../src/lib/password";
import { addDaysToKey, dateKeyInZone, zonedToUtc } from "../src/lib/time";

const TZ = "Asia/Karachi";

async function main() {
  const { db, sql } = createDb(resolveDatabaseUrl() ?? "", 1);

  const existing = await db.query.users.findFirst({ where: eq(users.email, "demo@calbuz.com") });
  if (existing) {
    console.log("Removing the previous demo account…");
    await db.delete(users).where(eq(users.id, existing.id));
  }

  const [owner] = await db
    .insert(users)
    .values({ email: "demo@calbuz.com", name: "Sana Malik", passwordHash: await hashPassword("calbuz123"), tourDoneAt: new Date(), welcomeEmailAt: new Date() })
    .returning();

  const [biz] = await db
    .insert(businesses)
    .values({
      ownerId: owner.id,
      slug: "glow-salon",
      name: "Glow Salon",
      description: "Hair, skin and bridal care in Gulberg, Lahore.",
      whatsappNumber: "+923001234567",
      address: "12 Main Boulevard, Gulberg III, Lahore",
      mapsUrl: "https://maps.google.com/?q=Gulberg+III+Lahore",
      plan: "business", // The demo exercises staff, clinic and front desk flows.
      paymentInstructions: "JazzCash 0300 1234567 (Sana Malik)",
    })
    .returning();

  const today = dateKeyInZone(new Date(), TZ);
  await setupBusinessDefaults(db, biz.id, today, "PK");

  const [ayesha, bilal] = await db
    .insert(staff)
    .values([
      { businessId: biz.id, name: "Ayesha", sortOrder: 0 },
      { businessId: biz.id, name: "Bilal", sortOrder: 1 },
    ])
    .returning();

  const svc = await db
    .insert(services)
    .values([
      {
        businessId: biz.id,
        slug: "haircut",
        name: "Haircut & blow-dry",
        description: "Wash, cut and blow-dry.",
        durationMinutes: 45,
        priceMinor: 150_000,
        bufferAfterMinutes: 15,
        sortOrder: 0,
      },
      {
        businessId: biz.id,
        slug: "facial",
        name: "Signature facial",
        description: "Deep cleanse, mask and massage.",
        durationMinutes: 60,
        priceMinor: 350_000,
        depositMinor: 50_000,
        sortOrder: 1,
        questions: [
          { id: "skintype", label: "Your skin type", type: "select", options: ["Dry", "Oily", "Combination", "Not sure"], required: true },
          { id: "allergies", label: "Any allergies we should know about?", type: "text", required: false },
        ],
      },
      {
        businessId: biz.id,
        slug: "bridal-trial",
        name: "Bridal makeup trial",
        description: "A full trial look before the big day. We confirm each request on WhatsApp.",
        durationMinutes: 120,
        priceMinor: 800_000,
        depositMinor: 200_000,
        requiresApproval: true,
        maxPerDay: 2,
        sortOrder: 2,
      },
      {
        businessId: biz.id,
        slug: "skin-care-class",
        name: "Skin-care basics class",
        description: "A small-group class: routines for Lahore's weather.",
        kind: "group",
        capacity: 8,
        durationMinutes: 90,
        priceMinor: 120_000,
        sortOrder: 3,
      },
    ])
    .returning();

  // Bilal only does haircuts; Ayesha does everything.
  await db.insert(serviceStaff).values([
    { serviceId: svc[0].id, staffId: ayesha.id },
    { serviceId: svc[0].id, staffId: bilal.id },
    { serviceId: svc[1].id, staffId: ayesha.id },
    { serviceId: svc[2].id, staffId: ayesha.id },
    { serviceId: svc[3].id, staffId: ayesha.id },
  ]);

  const people = await db
    .insert(clients)
    .values([
      { businessId: biz.id, name: "Hira Ahmed", phone: "+923211112233" },
      { businessId: biz.id, name: "Zainab Raza", phone: "+923334445566" },
      { businessId: biz.id, name: "Fatima Khan", phone: "+923007778899", email: "fatima@example.com" },
      { businessId: biz.id, name: "Mariam Shah", phone: "+923451234567" },
    ])
    .returning();

  let code = 1001;
  const book = (
    dayOffset: number,
    minute: number,
    serviceIdx: number,
    clientIdx: number,
    staffId: string,
    extra: Partial<typeof bookings.$inferInsert> = {},
  ) => {
    const s = svc[serviceIdx];
    const start = zonedToUtc(addDaysToKey(today, dayOffset), minute, TZ);
    const due = s.depositMinor || s.priceMinor;
    return {
      businessId: biz.id,
      serviceId: s.id,
      staffId,
      clientId: people[clientIdx].id,
      code: code++,
      manageToken: randomToken(),
      startAt: start,
      endAt: new Date(start.getTime() + s.durationMinutes * 60_000),
      paymentStatus: (s.priceMinor === 0 ? "none" : "pay_at_visit") as "none" | "pay_at_visit",
      amountDueMinor: due,
      // Demo data: don't email the sample clients.
      confirmationEmailAt: new Date(),
      reminderEmailAt: new Date(),
      ...extra,
    };
  };

  await db.insert(bookings).values([
    // Past visits, including two no-shows for Zainab
    book(-14, 11 * 60, 0, 1, ayesha.id, { attendance: "no_show" }),
    book(-7, 15 * 60, 0, 1, bilal.id, { attendance: "no_show" }),
    book(-7, 12 * 60, 1, 0, ayesha.id, { attendance: "arrived", paymentStatus: "paid", amountPaidMinor: 350_000 }),
    // Today
    book(0, 11 * 60, 0, 0, bilal.id),
    book(0, 14 * 60, 1, 2, ayesha.id, { paymentStatus: "deposit_paid", amountPaidMinor: 50_000 }),
    book(0, 17 * 60, 0, 3, ayesha.id, { source: "walk_in" }),
    // Tomorrow (the reminder queue)
    book(1, 10 * 60 + 30, 0, 2, bilal.id),
    book(1, 13 * 60, 1, 1, ayesha.id, { paymentStatus: "due" }),
    book(1, 16 * 60, 3, 0, ayesha.id),
    book(1, 16 * 60, 3, 3, ayesha.id),
    // Pending approval
    book(3, 12 * 60, 2, 3, ayesha.id, { status: "pending_approval" }),
  ]);

  console.log("Seeded Glow Salon.");
  console.log("  Owner login: demo@calbuz.com / calbuz123");
  console.log("  Booking page: /glow-salon");
  await sql.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
