import "server-only";
import { and, avg, count, desc, eq, ne, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { bookings, clients, reviews, services, staff, type Business, type Review } from "@/db/schema";
import { canReview, cleanReview, MAX_REPLY, cleanWords, reviewSettings, starText, type Rating } from "@/lib/reviews";
import { recordBookingEvent, getBookingById, getBookingByToken } from "./bookings";
import { claimSend, sendNewReviewEmail, sendReviewReplyEmail } from "./email";
import { notify } from "./notifications";

/** Reviews (Pro): see src/lib/reviews.ts for the rules. */

export const reviewOf = (bookingId: string) => db.query.reviews.findFirst({ where: eq(reviews.bookingId, bookingId) });

const notShown = sql<number>`count(*) filter (where ${reviews.status} <> 'shown')`.mapWith(Number);
const starsOnly = sql<number>`count(*) filter (where ${reviews.status} = 'shown' and ${reviews.body} = '')`.mapWith(Number);

/** The business's stars, from every review it got; null without any. */
async function ratingOf(businessId: string): Promise<Rating | null> {
  const [r] = await db.select({ average: avg(reviews.rating).mapWith(Number), count: count(), notShown, starsOnly }).from(reviews).where(eq(reviews.businessId, businessId));
  return r?.count ? r : null;
}

/** What the public pages show under the business's name; null while reviews are off. */
export const publicRating = cache(async (business: Business) => (reviewSettings(business) ? ratingOf(business.id) : null));

/** How many of the newest the booking page shows. */
const MOST_SHOWN = 40;

/** The reviews on the booking page, newest visit first. Stars without words count, but aren't listed. */
export async function publicReviews(business: Business) {
  const rating = await publicRating(business);
  if (!rating) return null;
  const list = await db
    .select({ id: reviews.id, rating: reviews.rating, body: reviews.body, name: reviews.name, reply: reviews.reply, visit: bookings.startAt, service: services.name })
    .from(reviews)
    .innerJoin(bookings, eq(bookings.id, reviews.bookingId))
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .where(and(eq(reviews.businessId, business.id), eq(reviews.status, "shown"), ne(reviews.body, "")))
    .orderBy(desc(bookings.startAt))
    .limit(MOST_SHOWN);
  return { rating, list };
}

export type PublicReviews = NonNullable<Awaited<ReturnType<typeof publicReviews>>>;

/** A client says how their visit was, or changes what they said. */
export async function saveReview(token: string, input: { rating: unknown; body: unknown; name: unknown }): Promise<{ error?: string }> {
  const data = await getBookingByToken(token);
  if (!data) return { error: "We can’t find this booking." };
  const { booking, business } = data;
  if (!canReview(business, booking, new Date())) return { error: `${business.name} isn’t taking a review of this visit.` };
  const clean = cleanReview(input);
  if ("error" in clean) return clean;
  const checkFirst = reviewSettings(business)!.checkFirst;
  const now = new Date();
  const [saved] = await db
    .insert(reviews)
    .values({ businessId: business.id, bookingId: booking.id, ...clean, status: checkFirst ? "new" : "shown" })
    .onConflictDoUpdate({
      target: reviews.bookingId,
      // Changed words wait for the owner again if they check first. What they hid stays hidden.
      set: { ...clean, updatedAt: now, ...(checkFirst ? { status: sql`case when ${reviews.status} = 'hidden' then 'hidden' else 'new' end` } : {}) },
    })
    .returning();
  const first = saved.createdAt.getTime() === saved.updatedAt.getTime();
  await recordBookingEvent(booking, first ? "review.left" : "review.changed", { type: "client", id: data.client.id }, { rating: saved.rating });
  // Once per visit, however often a review is deleted and written again.
  if (first && (await claimSend(booking.id, ["review_told"]))) {
    await notify({ businessId: business.id, kind: "review.new", title: `${starText(saved.rating)} from ${saved.name}`, body: saved.body || "They gave stars without writing anything.", href: "/app/reviews" });
    await sendNewReviewEmail(data, saved).catch((err) => console.error("[email] new review failed", saved.id, err));
  }
  return {};
}

export async function deleteReview(token: string) {
  const data = await getBookingByToken(token);
  if (!data) return;
  const gone = await db.delete(reviews).where(eq(reviews.bookingId, data.booking.id)).returning({ id: reviews.id });
  if (gone.length) await recordBookingEvent(data.booking, "review.deleted", { type: "client", id: data.client.id });
}

/* ---------- For the owner ---------- */

/** The newest reviews with who, what and when; the ones to look at come first. */
export async function reviewsFor(businessId: string, limit = 200) {
  const [rating, rows] = await Promise.all([
    ratingOf(businessId),
    db
      .select({ review: reviews, code: bookings.code, visit: bookings.startAt, service: services.name, person: staff.name, client: clients.name })
      .from(reviews)
      .innerJoin(bookings, eq(bookings.id, reviews.bookingId))
      .innerJoin(services, eq(services.id, bookings.serviceId))
      .innerJoin(clients, eq(clients.id, bookings.clientId))
      .leftJoin(staff, eq(staff.id, bookings.staffId))
      .where(eq(reviews.businessId, businessId))
      .orderBy(sql`${reviews.status} = 'new' desc`, desc(reviews.createdAt))
      .limit(limit),
  ]);
  return { rating, rows };
}

/** Each person's stars, best known first. */
export const ratingsByPerson = (businessId: string) =>
  db
    .select({ id: staff.id, name: staff.name, average: avg(reviews.rating).mapWith(Number), count: count() })
    .from(reviews)
    .innerJoin(bookings, eq(bookings.id, reviews.bookingId))
    .innerJoin(staff, eq(staff.id, bookings.staffId))
    .where(eq(reviews.businessId, businessId))
    .groupBy(staff.id)
    .orderBy(desc(count()), staff.name);

export async function showReview(businessId: string, userId: string, id: string, shown: boolean) {
  const status: Review["status"] = shown ? "shown" : "hidden";
  const [r] = await db.update(reviews).set({ status }).where(and(eq(reviews.id, id), eq(reviews.businessId, businessId), ne(reviews.status, status))).returning();
  const data = r && (await getBookingById(r.bookingId));
  if (data) await recordBookingEvent(data.booking, shown ? "review.shown" : "review.hidden", { type: "user", id: userId }, { rating: r.rating });
}

/** Answers a review, changes the answer, or takes it back when it's empty. Its writer gets the first one by email. */
export async function replyToReview(businessId: string, userId: string, id: string, raw: unknown) {
  const reply = cleanWords(raw, MAX_REPLY) || null;
  const before = await db.query.reviews.findFirst({ where: and(eq(reviews.id, id), eq(reviews.businessId, businessId)) });
  if (!before || before.reply === reply) return;
  const [r] = await db.update(reviews).set({ reply, repliedAt: reply ? (before.repliedAt ?? new Date()) : before.repliedAt }).where(eq(reviews.id, id)).returning();
  const data = await getBookingById(r.bookingId);
  if (!data || !reply) return;
  await recordBookingEvent(data.booking, "review.replied", { type: "user", id: userId }, { rating: r.rating });
  if (!before.repliedAt) await sendReviewReplyEmail(data, r).catch((err) => console.error("[email] review reply failed", id, err));
}

/** Everything clients said, for the owner's data export. */
export const reviewRows = (businessId: string) =>
  db
    .select({ booking: bookings.code, rating: reviews.rating, body: reviews.body, name: reviews.name, status: reviews.status, reply: reviews.reply, createdAt: reviews.createdAt })
    .from(reviews)
    .innerJoin(bookings, eq(bookings.id, reviews.bookingId))
    .where(eq(reviews.businessId, businessId))
    .orderBy(desc(reviews.createdAt));
