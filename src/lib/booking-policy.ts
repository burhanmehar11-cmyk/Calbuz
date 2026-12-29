/**
 * The business's cancellation and rescheduling policy: what a client may do
 * online, and until when. Pure, so the booking page, the server actions and
 * the emails all read the same rules.
 */
import { en, msg, type T } from "./i18n";

export interface PolicyRules {
  clientCanCancel: boolean;
  clientCanReschedule: boolean;
  cancelNoticeMinutes: number;
  rescheduleNoticeMinutes: number;
  /** null = no limit */
  maxReschedules: number | null;
}

export interface PolicyBooking {
  startAt: Date;
  endAt: Date;
  status: string;
  rescheduleCount: number;
  /** Clinic queue tickets belong to one day and doctor: moving them is done by the desk. */
  queueTicket: number | null;
}

export type ChangeKind = "cancel" | "reschedule";

export type ChangeCheck =
  | { ok: true; until: Date }
  | { ok: false; reason: "off" | "too_late" | "limit" | "over" | "cancelled" | "queue"; until?: Date };

/** The notice choices offered in settings, in minutes. */
export const NOTICE_CHOICES = [0, 60, 120, 240, 720, 1440, 2880, 4320, 10080] as const;
export const MAX_RESCHEDULE_CHOICES = [null, 1, 2, 3, 5] as const;

/** Whether the client may cancel or move this booking online right now. */
export function clientChange(kind: ChangeKind, rules: PolicyRules, b: PolicyBooking, now = new Date()): ChangeCheck {
  if (b.status === "cancelled") return { ok: false, reason: "cancelled" };
  if (b.endAt.getTime() <= now.getTime()) return { ok: false, reason: "over" };
  const allowed = kind === "cancel" ? rules.clientCanCancel : rules.clientCanReschedule;
  if (!allowed) return { ok: false, reason: "off" };
  if (kind === "reschedule" && b.queueTicket != null) return { ok: false, reason: "queue" };
  if (kind === "reschedule" && rules.maxReschedules != null && b.rescheduleCount >= rules.maxReschedules) {
    return { ok: false, reason: "limit" };
  }
  const notice = kind === "cancel" ? rules.cancelNoticeMinutes : rules.rescheduleNoticeMinutes;
  const until = new Date(b.startAt.getTime() - notice * 60_000);
  if (now.getTime() > until.getTime()) return { ok: false, reason: "too_late", until };
  return { ok: true, until };
}

/** "24 hours", "2 days", "30 minutes", "1 week". */
export function formatNotice(minutes: number, t: T = en): string {
  if (minutes % 10080 === 0 && minutes >= 10080) return t.n(minutes / 10080, "{n} week", "{n} weeks");
  if (minutes % 1440 === 0 && minutes >= 2880) return t.n(minutes / 1440, "{n} day", "{n} days");
  if (minutes % 60 === 0 && minutes >= 60) return t.n(minutes / 60, "{n} hour", "{n} hours");
  return t.n(minutes, "{n} minute", "{n} minutes");
}

/** The policy in plain sentences, for clients. */
export function policyLines(rules: PolicyRules, t: T = en): string[] {
  const lines: string[] = [];
  if (rules.clientCanReschedule) {
    const limit =
      rules.maxReschedules == null ? "" : rules.maxReschedules === 1 ? t(" (once per booking)") : t(" (up to {n} times)", { n: rules.maxReschedules });
    lines.push(
      rules.rescheduleNoticeMinutes > 0
        ? t("Change your time online up to {notice} before your appointment{limit}.", { notice: formatNotice(rules.rescheduleNoticeMinutes, t), limit })
        : t("Change your time online any time before your appointment{limit}.", { limit }),
    );
  } else {
    lines.push(t("To change your time, please contact us."));
  }
  if (rules.clientCanCancel) {
    lines.push(
      rules.cancelNoticeMinutes > 0
        ? t("Cancel online up to {notice} before your appointment.", { notice: formatNotice(rules.cancelNoticeMinutes, t) })
        : t("Cancel online any time before your appointment."),
    );
  } else {
    lines.push(t("To cancel, please contact us."));
  }
  return lines;
}

/** Why a change can't be made online, for the client. "both": neither can, for the same reason. */
export function blockedMessage(kind: ChangeKind | "both", check: Extract<ChangeCheck, { ok: false }>, rules: PolicyRules, business: string, t: T = en): string {
  const cancel = kind === "cancel";
  const both = kind === "both";
  switch (check.reason) {
    case "too_late":
      return cancel
        ? t("Online changes close {notice} before your appointment. To cancel now, please contact {business}.", { notice: formatNotice(rules.cancelNoticeMinutes, t), business })
        : t(both ? msg("Online changes close {notice} before your appointment. To change or cancel now, please contact {business}.") : msg("Online changes close {notice} before your appointment. To change the time now, please contact {business}."), { notice: formatNotice(rules.rescheduleNoticeMinutes, t), business });
    case "limit":
      return t("This booking has been moved as many times as {business} allows online. Please contact them to change it again.", { business });
    case "queue":
      return t("Queue tickets are for one day. To change the day, please contact {business}.", { business });
    case "off":
      return cancel ? t("To cancel, please contact {business}.", { business }) : both ? t("To change or cancel, please contact {business}.", { business }) : t("To change the time, please contact {business}.", { business });
    case "over":
      return t("This appointment has already taken place.");
    case "cancelled":
      return t("This booking is cancelled.");
  }
}

/** True when the policy is the default (anything goes), so pages can stay quiet about it. */
export function isOpenPolicy(rules: PolicyRules): boolean {
  return (
    rules.clientCanCancel &&
    rules.clientCanReschedule &&
    rules.cancelNoticeMinutes === 0 &&
    rules.rescheduleNoticeMinutes === 0 &&
    rules.maxReschedules == null
  );
}

/** The policy columns of a business row. */
export function policyOf(b: PolicyRules): PolicyRules {
  return {
    clientCanCancel: b.clientCanCancel,
    clientCanReschedule: b.clientCanReschedule,
    cancelNoticeMinutes: b.cancelNoticeMinutes,
    rescheduleNoticeMinutes: b.rescheduleNoticeMinutes,
    maxReschedules: b.maxReschedules,
  };
}

/** What the booking pages show about the policy; null when it's the open default with no words of the business's own. */
export function policyForClients(b: PolicyRules & { policyText: string | null }, t: T = en): { lines: string[]; text: string | null } | null {
  const text = b.policyText?.trim() || null;
  const rules = policyOf(b);
  if (isOpenPolicy(rules) && !text) return null;
  return { lines: isOpenPolicy(rules) ? [] : policyLines(rules, t), text };
}
