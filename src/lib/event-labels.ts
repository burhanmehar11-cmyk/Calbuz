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
  "messaging.confirmation_email": "Confirmation email",
  "messaging.reminder_email": "Reminder email",
  "job.reminders.run": "Reminder job ran",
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
