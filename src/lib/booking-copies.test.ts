import { describe, expect, it } from "vitest";
import { mayAskAgain, scopeLabel, wantsCopy } from "./booking-copies";

const services = [{ id: "s1", name: "Colour" }, { id: "s2", name: "Cut" }, { id: "s3", name: "Wash" }];
const staff = [{ id: "p1", name: "Ana" }, { id: "p2", name: "Ben" }, { id: "p3", name: "Cy" }];

describe("copies of booking emails", () => {
  it("covers every booking unless something is chosen", () => {
    expect(wantsCopy({ serviceIds: null, staffIds: null }, { serviceId: "s1", staffIds: [] })).toBe(true);
    expect(wantsCopy({ serviceIds: ["s1"], staffIds: null }, { serviceId: "s1", staffIds: [] })).toBe(true);
    expect(wantsCopy({ serviceIds: ["s1"], staffIds: null }, { serviceId: "s2", staffIds: ["p1"] })).toBe(false);
  });

  it("needs both the service and one of the people when both are chosen", () => {
    const scope = { serviceIds: ["s1", "s2"], staffIds: ["p1", "p2"] };
    expect(wantsCopy(scope, { serviceId: "s1", staffIds: ["p3", "p2"] })).toBe(true); // a co-host counts
    expect(wantsCopy(scope, { serviceId: "s1", staffIds: ["p3"] })).toBe(false);
    expect(wantsCopy(scope, { serviceId: "s3", staffIds: ["p1"] })).toBe(false);
    expect(wantsCopy(scope, { serviceId: "s1", staffIds: [] })).toBe(false); // nobody was given
  });

  it("says which bookings in words", () => {
    expect(scopeLabel({ serviceIds: null, staffIds: null }, services, staff)).toBe("All bookings");
    expect(scopeLabel({ serviceIds: ["s2", "s1"], staffIds: null }, services, staff)).toBe("Colour and Cut");
    expect(scopeLabel({ serviceIds: null, staffIds: ["p1", "p2", "p3"] }, services, staff)).toBe("All bookings with Ana, Ben or Cy");
    expect(scopeLabel({ serviceIds: ["s3"], staffIds: ["p1"] }, services, staff)).toBe("Wash with Ana");
    // A service that was deleted doesn't quietly become "all".
    expect(scopeLabel({ serviceIds: ["gone"], staffIds: null }, services, staff)).toMatch(/^No bookings/);
  });

  it("asks again only while unanswered, a day apart and three times at most", () => {
    const now = new Date("2027-01-05T10:00:00Z");
    const asked = (hoursAgo: number, asks: number, status = "asked") => ({ status, asks, askedAt: new Date(now.getTime() - hoursAgo * 3_600_000) });
    expect(mayAskAgain(asked(24, 1), now)).toBe(true);
    expect(mayAskAgain(asked(23, 1), now)).toBe(false);
    expect(mayAskAgain(asked(48, 3), now)).toBe(false);
    expect(mayAskAgain(asked(48, 1, "stopped"), now)).toBe(false);
    expect(mayAskAgain(asked(48, 1, "on"), now)).toBe(false);
  });
});
