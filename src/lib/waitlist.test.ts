import { describe, expect, it } from "vitest";
import { compare, mayTell, onTheirDays, stillToldOf, suitable, suits, wishLabel, type Told, type Wish } from "./waitlist";

const wish = (w: Partial<Wish> = {}): Wish => ({ fromDate: "2027-01-05", toDate: "2027-01-07", partOfDay: "any", timezone: "Asia/Karachi", startAt: null, ...w });
const at = (iso: string) => new Date(iso);

describe("waiting list", () => {
  it("takes both ends of the days, in the client's own zone", () => {
    expect(suits(wish(), at("2027-01-04T18:59:00Z"))).toBe(false); // 23:59 on the 4th in Karachi
    expect(suits(wish(), at("2027-01-04T19:00:00Z"))).toBe(true); // midnight
    expect(suits(wish(), at("2027-01-07T18:59:00Z"))).toBe(true);
    expect(suits(wish(), at("2027-01-07T19:00:00Z"))).toBe(false);
    // The same moment is another day in Los Angeles.
    expect(suits(wish({ timezone: "America/Los_Angeles", fromDate: "2027-01-04", toDate: "2027-01-04" }), at("2027-01-05T07:00:00Z"))).toBe(true);
  });

  it("splits the day at 12 and at 5", () => {
    const one = (partOfDay: Wish["partOfDay"], utc: string) => suits(wish({ partOfDay }), at(`2027-01-05T${utc}:00Z`));
    expect([one("morning", "06:59"), one("morning", "07:00")]).toEqual([true, false]);
    expect([one("afternoon", "06:59"), one("afternoon", "07:00"), one("afternoon", "11:59"), one("afternoon", "12:00")]).toEqual([false, true, true, false]);
    expect([one("evening", "11:59"), one("evening", "12:00"), one("evening", "18:59")]).toEqual([false, true, true]);
    expect(onTheirDays(wish({ partOfDay: "evening" }), at("2027-01-05T05:00:00Z"))).toBe(true);
  });

  it("matches only the class they asked for", () => {
    const w = wish({ startAt: at("2027-01-05T13:00:00Z"), fromDate: "2027-01-05", toDate: "2027-01-05" });
    expect(suits(w, at("2027-01-05T13:00:00Z"))).toBe(true);
    expect(suits(w, at("2027-01-05T14:00:00Z"))).toBe(false);
  });

  it("lists what suits them once, soonest first", () => {
    const open = ["2027-01-06T10:00:00.000Z", "2027-01-05T10:00:00.000Z", "2027-01-05T10:00:00.000Z", "2027-02-01T10:00:00.000Z"];
    expect(suitable(wish(), open)).toEqual(["2027-01-05T10:00:00.000Z", "2027-01-06T10:00:00.000Z"]);
  });

  it("holds back after three emails in an hour and six in a day", () => {
    const now = at("2027-01-05T12:00:00Z");
    const sent = (...minutesAgo: number[]): Told[] =>
      minutesAgo.flatMap((m) => ["a", "b"].map((s) => ({ start: `2027-01-0${s === "a" ? 6 : 7}T10:00:00.000Z`, at: new Date(now.getTime() - m * 60_000).toISOString() })));
    expect(mayTell([], now)).toBe(true);
    expect(mayTell(sent(1, 2), now)).toBe(true); // two emails, four times
    expect(mayTell(sent(1, 2, 3), now)).toBe(false);
    expect(mayTell(sent(1, 2, 61), now)).toBe(true);
    expect(mayTell(sent(61, 62, 63, 64, 65, 66), now)).toBe(false);
    expect(mayTell(sent(1441, 1442, 1443, 1444, 1445, 1446), now)).toBe(true);
  });

  it("forgets times that are over, except the last day's", () => {
    const now = at("2027-01-05T12:00:00Z");
    const old = { start: "2027-01-04T10:00:00.000Z", at: "2027-01-03T10:00:00.000Z" };
    const recent = { start: "2027-01-05T11:00:00.000Z", at: "2027-01-05T10:00:00.000Z" };
    const ahead = { start: "2027-01-09T11:00:00.000Z", at: "2027-01-01T10:00:00.000Z" };
    expect(stillToldOf([old, recent, ahead], now)).toEqual([recent, ahead]);
  });

  it("tells of a time once, and again if it closed in between", () => {
    const now = at("2027-01-01T12:00:00Z");
    const [a, b] = ["2027-01-05T10:00:00.000Z", "2027-01-06T10:00:00.000Z"];
    expect(compare({ ...wish(), told: [] }, [a], now)).toEqual({ fresh: [a], told: [] });
    const told: Told[] = [{ start: a, at: "2027-01-01T10:00:00.000Z" }];
    expect(compare({ ...wish(), told }, [a, b], now).fresh).toEqual([b]);
    // Somebody booked it…
    const after = compare({ ...wish(), told }, [], now);
    expect(after).toEqual({ fresh: [], told: [{ ...told[0], gone: true }] });
    // …and cancelled.
    expect(compare({ ...wish(), told: after.told }, [a], now).fresh).toEqual([a]);
  });

  it("says what they asked for", () => {
    expect(wishLabel(wish())).toBe("Tue, 5 Jan to Thu, 7 Jan, any time");
    expect(wishLabel(wish({ toDate: "2027-01-05", partOfDay: "morning" }))).toBe("Tue, 5 Jan, in the morning");
    expect(wishLabel(wish({ startAt: at("2027-01-05T13:00:00Z") }))).toBe("Tue, 5 Jan, 6:00 PM");
  });
});
