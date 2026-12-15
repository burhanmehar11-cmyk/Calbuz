/** Automatic client emails: reminders before a booking and a follow-up after it. Pure rules, no I/O. */

export type EmailReminder = { minutesBefore: number; subject?: string | null; message?: string | null };
export type FollowUpEmail = { minutesAfter: number; subject?: string | null; message?: string | null };

export const DEFAULT_REMINDERS: EmailReminder[] = [{ minutesBefore: 1440 }];
export const MAX_REMINDERS = 3;
export const REMINDER_CHOICES = [15, 30, 60, 120, 240, 720, 1440, 2880, 4320, 10080] as const;
export const FOLLOW_UP_CHOICES = [30, 60, 120, 240, 1440, 2880, 4320, 10080] as const;
export const EMAIL_TAGS = ["name", "service", "business", "date", "time", "staff", "link"] as const;
export type EmailVars = Partial<Record<(typeof EMAIL_TAGS)[number], string>>;

/** A follow-up is skipped for visits that ended longer ago than this (e.g. after turning it on). */
const FOLLOW_UP_STALE_MS = 3 * 24 * 3_600_000;
/** Bookings made this close to now get no reminder yet: the confirmation is enough. */
const FRESH_MS = 60 * 60_000;

export const reminderKey = (minutesBefore: number) => `reminder:${minutesBefore}`;
export const FOLLOW_UP_KEY = "follow_up";

export function formatLead(minutes: number): string {
  if (minutes % 10080 === 0) return minutes === 10080 ? "1 week" : `${minutes / 10080} weeks`;
  if (minutes % 1440 === 0) return minutes === 1440 ? "1 day" : `${minutes / 1440} days`;
  if (minutes % 60 === 0) return minutes === 60 ? "1 hour" : `${minutes / 60} hours`;
  return `${minutes} minutes`;
}

/** Fills [tags]; unknown or empty tags are dropped so clients never see brackets. */
export function renderEmail(body: string, vars: EmailVars): string {
  return body.replace(/\[([a-z_]+)\]/g, (_, key: string) => vars[key as keyof EmailVars] ?? "").replace(/[ \t]{2,}/g, " ").trim();
}

/**
 * Which reminder to send now, if any. When several are due at once (a booking
 * made late, or the job was down), only the closest one goes out; the others
 * are returned in `skip` so they are marked done and never sent late.
 */
export function dueReminder(
  reminders: EmailReminder[],
  booking: { startAt: Date; createdAt: Date },
  sent: ReadonlySet<string>,
  now: Date,
): { send: EmailReminder | null; skip: EmailReminder[] } {
  const start = booking.startAt.getTime();
  if (start <= now.getTime() || booking.createdAt.getTime() > now.getTime() - FRESH_MS) return { send: null, skip: [] };
  const due = reminders
    .filter((r) => !sent.has(reminderKey(r.minutesBefore)) && start - r.minutesBefore * 60_000 <= now.getTime())
    .sort((a, b) => a.minutesBefore - b.minutesBefore);
  if (!due.length) return { send: null, skip: [] };
  const [send, ...skip] = due;
  // Made after this reminder's own moment (booked 2 hours ahead, reminder at 1 day): a closer one may still come.
  const later = reminders.some((r) => r.minutesBefore < send.minutesBefore && !sent.has(reminderKey(r.minutesBefore)));
  if (later && booking.createdAt.getTime() > start - send.minutesBefore * 60_000) return { send: null, skip: due };
  return { send, skip };
}

export function followUpDue(f: FollowUpEmail | null | undefined, endAt: Date, now: Date): boolean {
  if (!f) return false;
  const at = endAt.getTime() + f.minutesAfter * 60_000;
  return at <= now.getTime() && now.getTime() - at < FOLLOW_UP_STALE_MS;
}

function clean(s: unknown, max: number): string | null {
  const v = typeof s === "string" ? s.trim().slice(0, max) : "";
  return v || null;
}

/** Reads the settings form. Free plans keep one reminder with CalBuz's own wording. */
export function parseReminderSettings(
  fd: { getAll(name: string): unknown[]; get(name: string): unknown },
  pro: boolean,
): { reminders: EmailReminder[]; followUp: FollowUpEmail | null } | { error: string } {
  const minutes = fd.getAll("minutesBefore").map(String);
  const subjects = fd.getAll("subject");
  const messages = fd.getAll("message");
  const reminders: EmailReminder[] = [];
  minutes.forEach((m, i) => {
    if (m === "off" || m === "") return;
    const n = Number(m);
    if (!(REMINDER_CHOICES as readonly number[]).includes(n)) return;
    reminders.push({ minutesBefore: n, subject: pro ? clean(subjects[i], 150) : null, message: pro ? clean(messages[i], 2000) : null });
  });
  if (new Set(reminders.map((r) => r.minutesBefore)).size !== reminders.length) return { error: "Choose a different time for each reminder." };
  if (reminders.length > MAX_REMINDERS) return { error: `Up to ${MAX_REMINDERS} reminders.` };
  if (!pro && (reminders.length > 1 || reminders.some((r) => r.subject || r.message))) {
    return { error: "More reminders and your own wording require Pro." };
  }
  reminders.sort((a, b) => b.minutesBefore - a.minutesBefore);

  let followUp: FollowUpEmail | null = null;
  const after = String(fd.get("followUpAfter") ?? "off");
  if (after !== "off") {
    if (!pro) return { error: "Follow-up emails require Pro." };
    const n = Number(after);
    if (!(FOLLOW_UP_CHOICES as readonly number[]).includes(n)) return { error: "Choose when to send the follow-up." };
    followUp = { minutesAfter: n, subject: clean(fd.get("followUpSubject"), 150), message: clean(fd.get("followUpMessage"), 2000) };
  }
  return { reminders, followUp };
}
