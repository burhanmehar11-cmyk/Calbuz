/** Plain-English names for activity event keys. Unknown keys fall back to a tidy version of the key. */
const LABELS: Record<string, string> = {
  "account.signed_up": "Account created",
  "account.login": "Signed in",
  "workspace.created": "Workspace created",
  "service.created": "Service created",
  "service.updated": "Service updated",
  "service.published": "Service turned on",
  "service.hidden": "Service turned off",
  "booking.created": "Booking created",
  "booking.approved": "Booking approved",
  "booking.cancelled": "Booking cancelled",
  "booking.attendance_marked": "Attendance marked",
  "booking.payment_recorded": "Host recorded a payment",
  "booking.payment_started": "Client opened online checkout",
  "booking.payment_received": "Client paid online",
  "booking.payment_failed": "Online checkout couldn't open",
  "messaging.confirmation_email": "Confirmation email",
  "messaging.reminder_email": "Reminder email",
  "job.reminders.run": "Reminder job ran",
  "job.messages.run": "WhatsApp scheduler ran",
  "integration.connected": "Integration connected",
  "integration.disconnected": "Integration disconnected",
  "integration.broken": "Integration needs reconnecting",
  "integration.booking_synced": "Booking sent to calendars",
  "integration.event_failed": "Calendar event failed",
  "integration.meeting_failed": "Zoom meeting failed",
  "queue.setting_changed": "Clinic queue turned on or off",
  "queue.ticket_issued": "Queue ticket issued",
  "queue.called": "Patient called",
  "queue.completed": "Visit completed",
  "queue.no_show": "Queue no-show",
  "queue.returned": "No-show back in line",
  "queue.delay_added": "Doctor delay added",
  "queue.delay_cleared": "Doctor delay cleared",
  "messaging.whatsapp_queue_ticket": "WhatsApp ticket message",
  "messaging.whatsapp_turn_alert": "WhatsApp turn alert",
  "messaging.whatsapp_follow_up": "WhatsApp follow-up",
  "messaging.whatsapp_opted_out": "WhatsApp updates turned off",
  "messaging.whatsapp_opted_in": "WhatsApp updates turned on",
  "messaging.whatsapp_stop": "WhatsApp STOP reply",
  "messaging.whatsapp_start": "WhatsApp START reply",
  "staff.bootstrap": "Owner access claimed",
  "staff.role_granted": "Staff role granted",
  "staff.role_revoked": "Staff role revoked",
  "staff.mfa_enrolment": "Authenticator set up",
  "staff.mfa_check": "Authenticator code",
  "staff.access_denied": "Admin access denied",
  "staff.reveal": "Contact detail revealed",
  "staff.slot_check": "Slot check run",
  "support.note_added": "Support note added",
};

export function eventLabel(key: string, result?: string): string {
  const base = LABELS[key] ?? key.replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  if (result === "failed" && (key === "account.login" || key.startsWith("messaging.") || key.startsWith("staff.mfa"))) {
    return `${base} failed`;
  }
  return base;
}

export const CATEGORY_LABELS: Record<string, string> = {
  customer: "Customer",
  booking: "Booking",
  billing: "Billing",
  messaging: "Messaging",
  staff: "Staff",
  security: "Security",
  system: "System",
};
