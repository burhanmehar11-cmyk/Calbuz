import { describe, expect, it } from "vitest";
import { blockedMessage, clientChange, formatNotice, isOpenPolicy, policyLines, type PolicyRules } from "./booking-policy";

const open: PolicyRules = {
  clientCanCancel: true,
  clientCanReschedule: true,
  cancelNoticeMinutes: 0,
  rescheduleNoticeMinutes: 0,
  maxReschedules: null,
};
const now = new Date("2026-12-15T10:00:00Z");
const booking = (hoursAhead: number, extra: Partial<Parameters<typeof clientChange>[2]> = {}) => ({
  startAt: new Date(now.getTime() + hoursAhead * 3_600_000),
  endAt: new Date(now.getTime() + (hoursAhead + 1) * 3_600_000),
  status: "confirmed",
  rescheduleCount: 0,
  queueTicket: null,
  ...extra,
});

describe("clientChange", () => {
  it("allows changes up to the start with the open policy", () => {
    expect(clientChange("cancel", open, booking(0.1), now).ok).toBe(true);
    expect(clientChange("reschedule", open, booking(0.1), now).ok).toBe(true);
  });
  it("closes online changes inside the notice window", () => {
    const rules = { ...open, cancelNoticeMinutes: 1440, rescheduleNoticeMinutes: 120 };
    expect(clientChange("cancel", rules, booking(23), now)).toMatchObject({ ok: false, reason: "too_late" });
    expect(clientChange("cancel", rules, booking(25), now).ok).toBe(true);
    expect(clientChange("reschedule", rules, booking(3), now).ok).toBe(true);
    expect(clientChange("reschedule", rules, booking(1), now)).toMatchObject({ ok: false, reason: "too_late" });
  });
  it("respects switches, the reschedule limit, the queue, past and cancelled bookings", () => {
    expect(clientChange("cancel", { ...open, clientCanCancel: false }, booking(48), now)).toMatchObject({ reason: "off" });
    expect(clientChange("reschedule", { ...open, maxReschedules: 2 }, booking(48, { rescheduleCount: 2 }), now)).toMatchObject({ reason: "limit" });
    expect(clientChange("reschedule", { ...open, maxReschedules: 2 }, booking(48, { rescheduleCount: 1 }), now).ok).toBe(true);
    expect(clientChange("reschedule", open, booking(48, { queueTicket: 4 }), now)).toMatchObject({ reason: "queue" });
    expect(clientChange("cancel", open, booking(48, { queueTicket: 4 }), now).ok).toBe(true);
    expect(clientChange("cancel", open, booking(-2), now)).toMatchObject({ reason: "over" });
    expect(clientChange("cancel", open, booking(48, { status: "cancelled" }), now)).toMatchObject({ reason: "cancelled" });
  });
});

describe("policy wording", () => {
  it("formats notice periods", () => {
    expect(formatNotice(30)).toBe("30 minutes");
    expect(formatNotice(60)).toBe("1 hour");
    expect(formatNotice(1440)).toBe("24 hours");
    expect(formatNotice(2880)).toBe("2 days");
    expect(formatNotice(10080)).toBe("1 week");
  });
  it("describes the rules", () => {
    expect(isOpenPolicy(open)).toBe(true);
    const strict = { ...open, cancelNoticeMinutes: 1440, maxReschedules: 1, clientCanReschedule: true };
    expect(isOpenPolicy(strict)).toBe(false);
    expect(policyLines(strict)).toEqual([
      "Change your time online any time before your appointment (once per booking).",
      "Cancel online up to 24 hours before your appointment.",
    ]);
    expect(policyLines({ ...open, clientCanCancel: false })[1]).toBe("To cancel, please contact us.");
    expect(blockedMessage("cancel", { ok: false, reason: "too_late" }, strict, "Glow Studio")).toBe(
      "Online changes close 24 hours before your appointment. To cancel now, please contact Glow Studio.",
    );
  });
});
