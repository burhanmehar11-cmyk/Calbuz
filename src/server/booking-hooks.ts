import "server-only";
import { and, eq, inArray, isNotNull, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { bookings, messageJobs } from "@/db/schema";
import { notifyBooking } from "./automation";
import { copiesSafe, sendCopies, sendPaidCopies } from "./copies";
import { sendBookingEmails, sendClientCancelledEmails, sendGiftReturnedEmail, sendGuestCancelledEmails, sendPaymentClaimEmail } from "./email";
import { scheduleAppointmentReminder } from "./message-jobs";
import { syncBooking, unsyncBooking } from "./integrations/sync";
import { syncKeyedApps, type BookingChange } from "./integrations/apps";
import { invoiceWhenPaid } from "./invoices";
import { waitlistAfterBooking } from "./waitlist";

/**
 * After a booking is saved or confirmed (online, desk, approval): calendar
 * events and the Zoom/Meet link first, so the confirmation email carries the
 * link, then the emails. Each part retries from the reminders job.
 */
export async function afterBookingSaved(bookingId: string, change?: BookingChange) {
  try {
    await scheduleAppointmentReminder(bookingId);
  } catch (err) {
    console.error("[reminders] scheduling failed", bookingId, err);
  }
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
  await notifyBooking(bookingId);
  await appsSafe(bookingId, change);
  // Paid already, by a gift card.
  if (change !== "rescheduled") {
    try {
      await invoiceWhenPaid(bookingId);
    } catch (err) {
      console.error("[invoices] making one failed", bookingId, err);
    }
  }
  await copiesSafe(sendCopies(bookingId, change === "rescheduled" ? "moved" : "saved"));
  await waitlistAfterBooking(bookingId);
}

/** Slack/Teams/Google Chat, HubSpot and Mailchimp: never let them hold up the rest. */
async function appsSafe(bookingId: string, change?: BookingChange) {
  try {
    await syncKeyedApps(bookingId, change);
  } catch (err) {
    console.error("[apps] sync failed", bookingId, err);
  }
}

/** After a cancellation: take it out of connected calendars and delete its Zoom meeting. */
export async function afterBookingCancelled(bookingId: string) {
  try {
    await unsyncBooking(bookingId);
  } catch (err) {
    console.error("[integrations] cancel sync failed", bookingId, err);
  }
  await notifyBooking(bookingId);
  await appsSafe(bookingId, "cancelled");
  try {
    await sendGuestCancelledEmails(bookingId);
  } catch (err) {
    console.error("[email] guest cancel failed", bookingId, err);
  }
  await copiesSafe(sendCopies(bookingId, "cancelled"));
  await waitlistAfterBooking(bookingId);
}

/** The business cancelled, or declined a request. The client hears about it from CalBuz only when a gift card got its money back. */
export async function afterOwnerCancelled(bookingId: string) {
  await afterBookingCancelled(bookingId);
  try {
    await sendGiftReturnedEmail(bookingId);
  } catch (err) {
    console.error("[email] gift card note failed", bookingId, err);
  }
}

/** A client cancelled: as above, plus the emails to the owner and the client. */
export async function afterClientCancelled(bookingId: string) {
  await afterBookingCancelled(bookingId);
  await sendClientCancelledEmails(bookingId);
}

/** A client says they paid: the owner is asked to check, and colleagues hear about it. */
export async function afterPaymentClaim(claimId: string) {
  await sendPaymentClaimEmail(claimId);
  await copiesSafe(sendPaidCopies(claimId));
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
      .where(
        and(
          eq(bookings.id, bookingId),
          or(
            eq(bookings.meetingProvider, "zoom"),
            // Meet and Teams links made with a calendar event; a fixed link pasted on the service has no event.
            and(inArray(bookings.meetingProvider, ["google_meet", "teams"]), isNotNull(bookings.meetingExternalId)),
          ),
        ),
      );
  } catch (err) {
    console.error("[integrations] reschedule unsync failed", bookingId, err);
  }
  try {
    // The WhatsApp reminder was for the old time: drop it (unless it's being sent right now) so a new one is queued.
    await db
      .delete(messageJobs)
      .where(and(eq(messageJobs.bookingId, bookingId), eq(messageJobs.kind, "appointment_reminder"), ne(messageJobs.status, "sending")));
  } catch (err) {
    console.error("[reminders] reschedule reset failed", bookingId, err);
  }
  await afterBookingSaved(bookingId, "rescheduled");
}
