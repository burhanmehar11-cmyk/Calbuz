import { describe, expect, it } from "vitest";
import { fitting, offer, readWanted, spread } from "./assistant";

const wanted = (from: string, to = from, earliest = 0, latest = 1439) => ({ from, to, earliest, latest });

describe("readWanted", () => {
  const today = "2027-03-10";
  it("keeps a sensible request", () => {
    expect(readWanted({ from: "2027-03-12", to: "2027-03-13", earliest: "12:00", latest: "17:30" }, today)).toEqual(wanted("2027-03-12", "2027-03-13", 720, 1050));
  });
  it("never looks back, and at most two weeks ahead of the first day", () => {
    expect(readWanted({ from: "2027-03-01", to: "2027-03-02" }, today)).toEqual(wanted(today));
    expect(readWanted({ from: "2027-04-01", to: "2028-01-01" }, today)).toEqual(wanted("2027-04-01", "2027-04-14"));
  });
  it("copes with nonsense", () => {
    expect(readWanted({ from: "Friday", to: 5, earliest: "late", latest: null }, today)).toEqual(wanted(today));
    expect(readWanted({ from: "2027-02-30", to: "2027-03-20", earliest: "18:00", latest: "09:00" }, today)).toEqual(wanted(today, "2027-03-20"));
  });
});

describe("fitting", () => {
  const starts = ["2027-03-12T09:00:00.000Z", "2027-03-12T15:00:00.000Z", "2027-03-12T23:30:00.000Z", "2027-03-13T10:00:00.000Z"];
  it("uses the visitor's own dates and hours", () => {
    expect(fitting(starts, "UTC", wanted("2027-03-12")).map((d) => d.starts.length)).toEqual([3]);
    // 23:30 UTC is already the 13th in Karachi, at 4:30 in the morning.
    expect(fitting(starts, "Asia/Karachi", wanted("2027-03-13"))).toEqual([{ date: "2027-03-13", starts: [starts[2], starts[3]] }]);
    expect(fitting(starts, "Asia/Karachi", wanted("2027-03-12", "2027-03-13", 720, 1439))).toEqual([
      { date: "2027-03-12", starts: [starts[0], starts[1]] },
      { date: "2027-03-13", starts: [starts[3]] },
    ]);
  });
  it("finds nothing when nothing fits", () => {
    expect(fitting(starts, "UTC", wanted("2027-03-14"))).toEqual([]);
    expect(fitting([], "UTC", wanted("2027-03-12"))).toEqual([]);
  });
});

describe("offer", () => {
  it("spreads the times and keeps both ends", () => {
    expect(spread([1, 2, 3, 4, 5, 6, 7, 8, 9], 3)).toEqual([1, 5, 9]);
    expect(spread([1, 2], 3)).toEqual([1, 2]);
    expect(spread([1, 2], 1)).toEqual([1]);
  });
  it("shows more times for one day than for several", () => {
    const day = (date: string) => ({ date, starts: Array.from({ length: 20 }, (_, i) => `${date}T${i}`) });
    expect(offer([day("a")])[0].starts).toHaveLength(8);
    expect(new Set(offer([day("a")])[0].starts).size).toBe(8);
    expect(offer([day("a"), day("b"), day("c"), day("d")]).map((d) => d.starts.length)).toEqual([3, 3, 3]);
  });
});
