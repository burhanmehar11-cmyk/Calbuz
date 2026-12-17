import { describe, expect, it } from "vitest";
import {
  buildView,
  followUpDueAt,
  formatCountdown,
  MINUTE,
  positionOf,
  turnAlertDue,
  turnAlertReady,
  type LineEntry,
} from "./queue";

const base = new Date("2026-12-11T10:00:00Z");
const at = (min: number) => new Date(base.getTime() + min * MINUTE);

function entry(ticket: number, startMin: number, status: LineEntry["status"] = "waiting", calledMin?: number, length = 10): LineEntry {
  return {
    id: `b${ticket}`,
    ticket,
    startAt: at(startMin),
    endAt: at(startMin + length),
    status,
    calledAt: calledMin === undefined ? null : at(calledMin),
  };
}

describe("clinic queue position", () => {
  // #12 is being seen (called at 10:00, a 10-minute visit), #13 and #14 wait; all slots are in the past.
  const line = [entry(11, -30, "completed"), entry(12, -20, "serving", 0), entry(13, -10), entry(14, -5)];

  it("counts the patient being seen as ahead", () => {
    const pos = positionOf(buildView(line), "b14", at(4), 0);
    expect(pos.status).toBe("waiting");
    expect(pos.ahead).toBe(2);
  });

  it("estimates from the time left in the visit plus the visits ahead", () => {
    // At 10:04: 6 minutes left for #12, then #13's 10 minutes → 10:20.
    const pos = positionOf(buildView(line), "b14", at(4), 0);
    expect(pos.estimatedStart?.toISOString()).toBe(at(20).toISOString());
    expect(formatCountdown(pos.estimatedStart!.getTime() - at(4).getTime())).toBe("16:00");
  });

  it("adds the doctor's delay", () => {
    const pos = positionOf(buildView(line), "b14", at(4), 10);
    expect(pos.estimatedStart?.toISOString()).toBe(at(30).toISOString());
  });

  it("never estimates before the booked slot", () => {
    const later = [entry(1, 0, "serving", 0), entry(2, 60)];
    const pos = positionOf(buildView(later), "b2", at(1), 0);
    expect(pos.estimatedStart?.toISOString()).toBe(at(60).toISOString());
    expect(pos.ahead).toBe(1);
  });

  it("orders the line by slot, then ticket, so walk-ins slot in by time", () => {
    const mixed = [entry(5, 30), entry(3, 10), entry(4, 10)];
    expect(buildView(mixed).waiting.map((e) => e.ticket)).toEqual([3, 4, 5]);
  });

  it("reports called, completed and no-show", () => {
    const v = buildView([entry(1, 0, "serving", 0), entry(2, 0, "completed"), entry(3, 0, "no_show")]);
    expect(positionOf(v, "b1", at(0), 0).status).toBe("called");
    expect(positionOf(v, "b2", at(0), 0).status).toBe("completed");
    expect(positionOf(v, "b3", at(0), 0).status).toBe("no_show");
    expect(positionOf(v, "zz", at(0), 0).status).toBe("not_in_line");
  });

  it("an overrun visit leaves no time remaining, not negative", () => {
    const v = buildView([entry(1, -60, "serving", -30), entry(2, -50)]);
    expect(positionOf(v, "b2", at(0), 0).estimatedStart?.toISOString()).toBe(at(0).toISOString());
  });

  it("counts down while a visit is in progress: the estimate stays put as time passes", () => {
    const v = buildView(line);
    const a = positionOf(v, "b14", at(4), 0);
    const b = positionOf(v, "b14", at(7), 0);
    expect(a.hold).toBeNull();
    expect(b.estimatedStart?.toISOString()).toBe(a.estimatedStart?.toISOString());
  });

  it("holds the estimate when nobody is being seen, since it moves with the clock", () => {
    const v = buildView([entry(1, -30, "completed"), entry(2, -20), entry(3, -10)]);
    const a = positionOf(v, "b3", at(0), 0);
    const b = positionOf(v, "b3", at(3), 0);
    expect(a.hold).toBe("idle");
    // The same 10-minute wait 3 minutes later: a countdown would loop back up.
    expect(b.estimatedStart!.getTime() - at(3).getTime()).toBe(a.estimatedStart!.getTime() - at(0).getTime());
  });

  it("holds the estimate while the current visit runs over", () => {
    const v = buildView([entry(1, -60, "serving", -30), entry(2, -50), entry(3, -40)]);
    expect(positionOf(v, "b3", at(0), 0).hold).toBe("overrun");
  });

  it("doesn't hold when the booked slot decides the time", () => {
    const v = buildView([entry(1, 0, "completed"), entry(2, 60)]);
    const pos = positionOf(v, "b2", at(1), 0);
    expect(pos.hold).toBeNull();
    expect(pos.estimatedStart?.toISOString()).toBe(at(60).toISOString());
  });
});

describe("turn alert timing", () => {
  it("is due 15 minutes before the estimate", () => {
    expect(turnAlertDue(at(40), at(0)).toISOString()).toBe(at(25).toISOString());
  });
  it("is due now when a queue jump already put it inside 15 minutes", () => {
    expect(turnAlertDue(at(8), at(0)).toISOString()).toBe(at(0).toISOString());
  });
  it("rechecks before sending, with a minute of slack", () => {
    expect(turnAlertReady(at(15), at(0))).toBe(true);
    expect(turnAlertReady(at(16), at(0))).toBe(true);
    expect(turnAlertReady(at(17), at(0))).toBe(false);
  });
});

describe("follow-up timing", () => {
  it("is N days later at the same clinic time", () => {
    // 14:30 in Karachi (UTC+5) on 11 Dec → 14:30 on 18 Dec.
    const done = new Date("2026-12-11T09:30:00Z");
    expect(followUpDueAt(done, 7, "Asia/Karachi").toISOString()).toBe("2026-12-18T09:30:00.000Z");
    expect(followUpDueAt(done, 14, "Asia/Karachi").toISOString()).toBe("2026-12-25T09:30:00.000Z");
  });
  it("keeps late visits inside daytime hours", () => {
    // 22:00 local → 20:00 local.
    const late = new Date("2026-12-11T17:00:00Z");
    expect(followUpDueAt(late, 3, "Asia/Karachi").toISOString()).toBe("2026-12-14T15:00:00.000Z");
  });
  it("follows daylight saving in the clinic's zone", () => {
    // 10:00 in London on 20 Mar (GMT) → 10:00 on 3 Apr (BST, UTC+1).
    const done = new Date("2026-03-20T10:00:00Z");
    expect(followUpDueAt(done, 14, "Europe/London").toISOString()).toBe("2026-04-03T09:00:00.000Z");
  });
});

describe("countdown", () => {
  it("formats minutes and hours", () => {
    expect(formatCountdown(14 * MINUTE)).toBe("14:00");
    expect(formatCountdown(65 * MINUTE)).toBe("1:05:00");
    expect(formatCountdown(-5)).toBe("00:00");
  });
});
