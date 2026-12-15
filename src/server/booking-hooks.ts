import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { bookings } from "@/db/schema";
import { sendBookingEmails, sendClientCancelledEmails } from "./email";
import { syncBooking, unsyncBooking } from "./integrations/sync";

/**
 * After a booking is saved or confirmed (online, desk, approval): calendar
 * events and the Zoom/Meet link first, so the confirmation email carries the
 * link, then the emails. Each part retries from the reminders job.
 */
export async function afterBookingSaved(bookingId: string) {
  try {
    await syncBooking(bookingId);
  } catch (err) {
    console.error("[integrations] sync failed", bookingId, err);
  }
  try {
    await sendBookingEmails(bookingId);
  } catch (err) {
    console.error("[email] confirmation failed", bookingId, err);
  }
}

/** After a cancellation: take it out of connected calendars and delete its Zoom meeting. */
export async function afterBookingCancelled(bookingId: string) {
  try {
    await unsyncBooking(bookingId);
  } catch (err) {
    console.error("[integrations] cancel sync failed", bookingId, err);
  }
}

/** A client cancelled: as above, plus the emails to the owner and the client. */
export async function afterClientCancelled(bookingId: string) {
  await afterBookingCancelled(bookingId);
  await sendClientCancelledEmails(bookingId);
}

/**
 * A booking moved: take down the old calendar events and video meeting, make
 * new ones at the new time, then send the "moved" emails (with the new link).
 */
export async function afterBookingRescheduled(bookingId: string) {
  try {
    await unsyncBooking(bookingId);
    // A Zoom or Meet link made for the old time goes with it; a fixed link on the service stays.
    await db
      .update(bookings)
      .set({ meetingProvider: null, meetingUrl: null, meetingExternalId: null })
      .where(and(eq(bookings.id, bookingId), inArray(bookings.meetingProvider, ["zoom", "google_meet"])));
  } catch (err) {
    console.error("[integrations] reschedule unsync failed", bookingId, err);
  }
  await afterBookingSaved(bookingId);
}
