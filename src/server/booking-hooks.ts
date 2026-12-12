import "server-only";
import { sendBookingEmails } from "./email";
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
