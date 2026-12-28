import { describe, expect, it } from "vitest";
import { computeAvailability, cutOut, pickResourceForSlot, weekStartKey, type AvailabilityInput } from "./availability";
import { formatTime } from "./time";

const TZ = "Asia/Karachi"; // UTC+5, no DST

// Monday–Saturday 10 AM – 6 PM
const weekdays = [1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  startMinute: 10 * 60,
  endMinute: 18 * 60,
}));

function base(overrides: Partial<AvailabilityInput> = {}): AvailabilityInput {
  return {
    business: {
      timezone: TZ,
      minNoticeMinutes: 60,
      bookingWindowDays: 30,
      slotIncrementMinutes: 30,
      fridayBreak: { startMinute: 13 * 60, endMinute: 14 * 60 + 30 },
    },
    service: {
      id: "svc",
      durationMinutes: 60,
      bufferBeforeMinutes: 0,
      bufferAfterMinutes: 0,
      capacity: 1,
    },
    businessHours: weekdays,
    businessOverrides: [],
    closedDates: [],
    resources: [{ id: null }],
    bookings: [],
    // Sunday 13 Dec 2026, 9:00 AM in Karachi
    now: new Date("2026-12-13T04:00:00Z"),
    fromDate: "2026-12-14",
    days: 1,
    ...overrides,
  };
}

const times = (day: { slots: { start: string }[] }) =>
  day.slots.map((s) => formatTime(new Date(s.start), TZ));

describe("computeAvailability", () => {
  it("lists hourly services every 30 minutes inside opening hours", () => {
    const [day] = computeAvailability(base());
    expect(day.date).toBe("2026-12-14");
    expect(times(day)[0]).toBe("10:00 AM");
    expect(times(day).at(-1)).toBe("5:00 PM"); // 5–6 PM is the last that fits
    expect(day.slots).toHaveLength(15);
    // Slot instants are in Karachi time
    expect(day.slots[0].start).toBe("2026-12-14T05:00:00.000Z");
  });

  it("is closed on days with no hours (Sunday)", () => {
    const [day] = computeAvailability(base({ fromDate: "2026-12-13" }));
    expect(day.slots).toEqual([]);
  });

  it("removes the Friday prayer break", () => {
    const [day] = computeAvailability(base({ fromDate: "2026-12-18" }));
    const t = times(day);
    expect(t).toContain("12:00 PM"); // 12–1 PM fits before the break
    expect(t).not.toContain("12:30 PM"); // would run into 1 PM
    expect(t).not.toContain("1:00 PM");
    expect(t).toContain("2:30 PM");
  });

  it("closes holidays", () => {
    const [day] = computeAvailability(base({ fromDate: "2026-12-25", closedDates: ["2026-12-25"] }));
    expect(day.slots).toEqual([]);
  });

  it("applies date overrides with special hours", () => {
    const [day] = computeAvailability(
      base({
        businessOverrides: [{ date: "2026-12-14", closed: false, startMinute: 12 * 60, endMinute: 14 * 60 }],
      }),
    );
    expect(times(day)).toEqual(["12:00 PM", "12:30 PM", "1:00 PM"]);
  });

  it("respects minimum notice", () => {
    // Now is Monday 10:20 AM; 60 min notice → first slot 11:30 AM
    const [day] = computeAvailability(base({ now: new Date("2026-12-14T05:20:00Z") }));
    expect(times(day)[0]).toBe("11:30 AM");
  });

  it("returns nothing beyond the booking window or in the past", () => {
    const res = computeAvailability(
      base({
        business: { ...base().business, bookingWindowDays: 2 },
        fromDate: "2026-12-12",
        days: 5,
      }),
    );
    expect(res.map((d) => [d.date, d.slots.length > 0])).toEqual([
      ["2026-12-12", false], // yesterday
      ["2026-12-13", false], // Sunday, closed
      ["2026-12-14", true],
      ["2026-12-15", true],
      ["2026-12-16", false], // beyond 2-day window
    ]);
  });

  it("blocks times overlapping a booking, including buffers", () => {
    const [day] = computeAvailability(
      base({
        service: { ...base().service, bufferAfterMinutes: 15 },
        bookings: [
          {
            staffId: null,
            serviceId: "other",
            start: new Date("2026-12-14T07:00:00Z"), // 12:00 PM
            end: new Date("2026-12-14T08:00:00Z"), // 1:00 PM
          },
        ],
      }),
    );
    const t = times(day);
    expect(t).toContain("10:30 AM"); // ends 11:30 + 15 min buffer, fine
    expect(t).not.toContain("11:00 AM"); // ends 12:00 but buffer runs to 12:15
    expect(t).not.toContain("12:30 PM");
    expect(t).toContain("1:00 PM");
  });

  it("shares seats for group services", () => {
    const groupStart = new Date("2026-12-14T05:00:00Z"); // 10 AM
    const booking = {
      staffId: null,
      serviceId: "svc",
      start: groupStart,
      end: new Date("2026-12-14T06:00:00Z"),
    };
    const input = base({ service: { ...base().service, capacity: 3 }, bookings: [booking, booking] });
    const [day] = computeAvailability(input);
    expect(day.slots[0].seatsLeft).toBe(1);
    // 10:30 overlaps the 10 AM class, so it's blocked
    expect(times(day)).not.toContain("10:30 AM");

    const full = computeAvailability({ ...input, bookings: [booking, booking, booking] })[0];
    expect(times(full)).not.toContain("10:00 AM");
  });

  it("enforces a daily maximum", () => {
    const [day] = computeAvailability(
      base({
        service: { ...base().service, maxPerDay: 1 },
        bookings: [
          {
            staffId: null,
            serviceId: "svc",
            start: new Date("2026-12-14T05:00:00Z"),
            end: new Date("2026-12-14T06:00:00Z"),
          },
        ],
      }),
    );
    expect(day.slots).toEqual([]);
  });

  it("merges staff and uses each person's own hours", () => {
    const [day] = computeAvailability(
      base({
        resources: [
          { id: "ayesha" }, // business hours
          { id: "bilal", hours: [{ weekday: 1, startMinute: 16 * 60, endMinute: 20 * 60 }] },
        ],
        bookings: [
          {
            staffId: "ayesha",
            serviceId: "svc",
            start: new Date("2026-12-14T11:00:00Z"), // 4 PM
            end: new Date("2026-12-14T12:00:00Z"),
          },
        ],
      }),
    );
    const at = (label: string) =>
      day.slots.find((s) => formatTime(new Date(s.start), TZ) === label)?.resourceIds;
    expect(at("10:00 AM")).toEqual(["ayesha"]);
    expect(at("4:00 PM")).toEqual(["bilal"]); // Ayesha is booked
    expect(at("7:00 PM")).toEqual(["bilal"]); // after business hours, Bilal works late
    expect(at("5:00 PM")).toEqual(["ayesha", "bilal"]);
  });
});

describe("pickResourceForSlot", () => {
  const input = base({
    resources: [{ id: "ayesha" }, { id: "bilal" }],
    bookings: [
      {
        staffId: "ayesha",
        serviceId: "svc",
        start: new Date("2026-12-14T05:00:00Z"),
        end: new Date("2026-12-14T06:00:00Z"),
      },
    ],
  });

  it("assigns the least busy free person for 'Anyone available'", () => {
    expect(pickResourceForSlot(input, "2026-12-14T09:00:00.000Z")).toEqual({
      ok: true,
      resourceId: "bilal",
    });
  });

  it("honours a chosen staff member only if they're free", () => {
    expect(pickResourceForSlot(input, "2026-12-14T05:00:00.000Z", "ayesha")).toEqual({ ok: false });
    expect(pickResourceForSlot(input, "2026-12-14T05:00:00.000Z", "bilal")).toEqual({
      ok: true,
      resourceId: "bilal",
    });
  });

  it("rejects times that aren't on the grid", () => {
    expect(pickResourceForSlot(input, "2026-12-14T05:10:00.000Z")).toEqual({ ok: false });
    expect(pickResourceForSlot(input, "not a date")).toEqual({ ok: false });
  });
});

describe("two people who teach the same class", () => {
  const ten = "2026-12-14T05:00:00.000Z";
  const seat = (staffId: string) => ({ staffId, serviceId: "svc", start: new Date(ten), end: new Date("2026-12-14T06:00:00Z") });
  const input = (bookings: AvailabilityInput["bookings"]) =>
    base({ service: { ...base().service, capacity: 3 }, resources: [{ id: "ayesha" }, { id: "bilal" }], bookings });

  it("fills the class that's on before starting a second one", () => {
    for (const mode of ["least_busy", "rotate", "balanced"] as const) {
      expect(pickResourceForSlot(input([seat("bilal")]), ten, null, mode)).toEqual({ ok: true, resourceId: "bilal" });
    }
  });

  it("starts the second one when the first is full", () => {
    expect(pickResourceForSlot(input([seat("bilal"), seat("bilal"), seat("bilal")]), ten)).toEqual({ ok: true, resourceId: "ayesha" });
  });

  it("lists a full class for the waiting list, but never books it", () => {
    const both = input([...Array(3).fill(seat("ayesha")), ...Array(3).fill(seat("bilal"))]);
    const at = (more: Partial<AvailabilityInput>) => computeAvailability({ ...both, ...more })[0].slots.find((s) => s.start === ten);
    expect(at({})).toBeUndefined();
    expect(at({ showFull: true })).toEqual({ start: ten, minute: 600, resourceIds: [], seatsLeft: 0 });
    // The rest of the day is the same with and without.
    expect(computeAvailability({ ...both, showFull: true })[0].slots.filter((s) => s.seatsLeft > 0)).toEqual(computeAvailability(both)[0].slots);
    expect(pickResourceForSlot({ ...both, showFull: true }, ten)).toEqual({ ok: false });
    // One teacher still has seats: it isn't full.
    const half = { ...input(Array(3).fill(seat("ayesha"))), showFull: true };
    expect(computeAvailability(half)[0].slots.find((s) => s.start === ten)).toEqual({ start: ten, minute: 600, resourceIds: ["bilal"], seatsLeft: 3 });
    expect(pickResourceForSlot(half, ten, "ayesha")).toEqual({ ok: false });
  });

  it("doesn't call a taken 1:1 time full when something else is on", () => {
    const other = { staffId: "ayesha", serviceId: "other", start: new Date(ten), end: new Date("2026-12-14T06:00:00Z") };
    const day = computeAvailability(base({ service: { ...base().service, capacity: 3 }, resources: [{ id: "ayesha" }], bookings: [other], showFull: true }))[0];
    expect(day.slots.find((s) => s.start === ten)).toBeUndefined();
  });

  it("still goes to the person a client chose", () => {
    expect(pickResourceForSlot(input([seat("bilal")]), ten, "ayesha")).toEqual({ ok: true, resourceId: "ayesha" });
  });
});

describe("cutting CalBuz's own events out of busy times", () => {
  const time = (from: number, to: number) => ({
    start: new Date(Date.UTC(2026, 11, 14, from)),
    end: new Date(Date.UTC(2026, 11, 14, to)),
  });
  const cut = (blocks: [number, number][], times: [number, number][]) =>
    cutOut(blocks.map((b) => time(...b)), times.map((t) => time(...t))).map((b) => [b.start.getUTCHours(), b.end.getUTCHours()]);

  it("removes an event that is the whole block", () => {
    expect(cut([[10, 11]], [[10, 11]])).toEqual([]);
  });

  it("keeps what the calendar joined to it", () => {
    expect(cut([[9, 13]], [[10, 11]])).toEqual([[9, 10], [11, 13]]);
    expect(cut([[10, 13]], [[10, 11], [11, 12]])).toEqual([[12, 13]]);
  });

  it("leaves other times alone", () => {
    expect(cut([[9, 10], [14, 15]], [[10, 11], [12, 16]])).toEqual([[9, 10]]);
    expect(cut([[9, 10]], [])).toEqual([[9, 10]]);
  });

  it("keeps whose calendar it is", () => {
    const block = { ...time(9, 12), staffId: "ayesha", allResources: false };
    expect(cutOut([block], [time(10, 11)]).every((b) => b.staffId === "ayesha")).toBe(true);
  });
});

describe("connected calendar busy times", () => {
  // 11:00–12:30 Karachi on Monday 14 Dec
  const meeting = { start: new Date("2026-12-14T06:00:00Z"), end: new Date("2026-12-14T07:30:00Z") };
  const staffHours = (id: string) => ({ id, hours: weekdays, overrides: [] });

  it("blocks slots that overlap a busy block", () => {
    const [day] = computeAvailability(base({ busy: [{ staffId: null, allResources: true, ...meeting }] }));
    const t = times(day);
    expect(t).toContain("10:00 AM");
    expect(t).not.toContain("10:30 AM");
    expect(t).not.toContain("11:00 AM");
    expect(t).not.toContain("12:00 PM");
    expect(t).toContain("12:30 PM");
  });

  it("only blocks the person whose calendar it is", () => {
    const input = base({ resources: [staffHours("ayesha"), staffHours("bilal")], busy: [{ staffId: "ayesha", ...meeting }] });
    const [day] = computeAvailability(input);
    const eleven = day.slots.find((s) => formatTime(new Date(s.start), TZ) === "11:00 AM");
    expect(eleven?.resourceIds).toEqual(["bilal"]);
  });

  it("a business-wide calendar blocks everyone", () => {
    const input = base({ resources: [staffHours("ayesha"), staffHours("bilal")], busy: [{ staffId: null, allResources: true, ...meeting }] });
    const [day] = computeAvailability(input);
    expect(times(day)).not.toContain("11:00 AM");
  });

  it("doesn't count toward the daily limit", () => {
    const input = base({ service: { ...base().service, maxPerDay: 1 }, busy: [{ staffId: null, allResources: true, ...meeting }] });
    const [day] = computeAvailability(input);
    expect(day.slots.length).toBeGreaterThan(0);
  });
});

describe("collective services", () => {
  const input = base({
    collective: true,
    resources: [{ id: "ayesha" }, { id: "bilal" }],
    bookings: [
      // Ayesha busy 10–11, Bilal busy 11–12 (Karachi time)
      { staffId: "ayesha", serviceId: "other", start: new Date("2026-12-14T05:00:00Z"), end: new Date("2026-12-14T06:00:00Z") },
      { staffId: "bilal", serviceId: "other", start: new Date("2026-12-14T06:00:00Z"), end: new Date("2026-12-14T07:00:00Z") },
    ],
  });

  it("only offers times when everyone is free", () => {
    const [day] = computeAvailability(input);
    expect(times(day).slice(0, 2)).toEqual(["12:00 PM", "12:30 PM"]);
    expect(day.slots[0].resourceIds).toEqual(["ayesha", "bilal"]);
  });

  it("books with the first host leading, ignoring a preference", () => {
    expect(pickResourceForSlot(input, "2026-12-14T07:00:00.000Z", "bilal")).toEqual({ ok: true, resourceId: "ayesha" });
    expect(pickResourceForSlot(input, "2026-12-14T05:30:00.000Z")).toEqual({ ok: false });
  });
});

describe("booking limits and team assignment", () => {
  const busy = (staffId: string | null, iso: string, mins = 60) => ({
    staffId,
    serviceId: "svc",
    start: new Date(iso),
    end: new Date(new Date(iso).getTime() + mins * 60_000),
  });

  it("closes the rest of the week once the weekly limit is reached", () => {
    const input = base({
      service: { ...base().service, maxPerWeek: 2 },
      days: 7,
      // Mon 14 and Tue 15 Dec are taken; the week (Mon–Sun) is full.
      serviceWeekStarts: [new Date("2026-12-14T05:00:00Z"), new Date("2026-12-15T05:00:00Z")],
    });
    const days = computeAvailability(input);
    expect(days.find((d) => d.date === "2026-12-16")?.slots).toEqual([]);
    // Monday 21 Dec starts a new week.
    const next = computeAvailability({ ...input, fromDate: "2026-12-21", days: 1 });
    expect(next[0].slots.length).toBeGreaterThan(0);
  });

  it("weekStartKey starts weeks on Monday", () => {
    expect(weekStartKey("2026-12-14")).toBe("2026-12-14");
    expect(weekStartKey("2026-12-20")).toBe("2026-12-14");
    expect(weekStartKey("2026-12-21")).toBe("2026-12-21");
  });

  it("skips a person who reached their daily cap; calendar busy time doesn't count", () => {
    const input = base({
      resources: [{ id: "ayesha", maxPerDay: 1 }, { id: "bilal" }],
      bookings: [busy("ayesha", "2026-12-14T05:00:00Z"), { ...busy("bilal", "2026-12-14T06:00:00Z"), serviceId: "__calendar_busy__" }],
    });
    const [day] = computeAvailability(input);
    const at = (iso: string) => day.slots.find((s) => s.start === iso)?.resourceIds;
    expect(at("2026-12-14T09:00:00.000Z")).toEqual(["bilal"]);
    const capped = base({ resources: [{ id: "bilal", maxPerDay: 1 }], bookings: [{ ...busy("bilal", "2026-12-14T05:00:00Z"), serviceId: "__calendar_busy__" }] });
    expect(computeAvailability(capped)[0].slots.length).toBeGreaterThan(0);
  });

  it("round robin prefers high priority, then takes turns", () => {
    const input = base({ resources: [{ id: "ayesha", priority: 1 }, { id: "bilal", priority: 2 }, { id: "cara", priority: 2 }] });
    expect(pickResourceForSlot(input, "2026-12-14T09:00:00.000Z", null, "rotate")).toEqual({ ok: true, resourceId: "bilal" });
    // When the high-priority people are busy, normal priority takes it.
    const busyTop = { ...input, bookings: [busy("bilal", "2026-12-14T09:00:00Z"), busy("cara", "2026-12-14T09:00:00Z")] };
    expect(pickResourceForSlot(busyTop, "2026-12-14T09:00:00.000Z", null, "rotate")).toEqual({ ok: true, resourceId: "ayesha" });
    // `true` is the old round robin flag.
    expect(pickResourceForSlot(input, "2026-12-14T09:00:00.000Z", null, true)).toEqual({ ok: true, resourceId: "bilal" });
  });

  it("balanced round robin gives it to whoever has the fewest bookings that week", () => {
    const input = base({ resources: [{ id: "ayesha" }, { id: "bilal" }, { id: "cara" }], weekLoad: { ayesha: 4, bilal: 2, cara: 2 } });
    expect(pickResourceForSlot(input, "2026-12-14T09:00:00.000Z", null, "balanced")).toEqual({ ok: true, resourceId: "bilal" });
    expect(pickResourceForSlot({ ...input, weekLoad: { ayesha: 0, bilal: 2, cara: 1 } }, "2026-12-14T09:00:00.000Z", null, "balanced")).toEqual({ ok: true, resourceId: "ayesha" });
  });
});
