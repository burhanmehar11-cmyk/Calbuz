import { describe, expect, it } from "vitest";
import { buildIcs } from "./ics";

const event = {
  uid: "abc",
  start: new Date("2027-01-05T09:00:00Z"),
  end: new Date("2027-01-05T09:30:00Z"),
  title: "Haircut, Glow; Salon",
  organizer: { name: 'Glow, "Salon"', email: "bookings@example.com" },
};
const unfold = (s: string) => s.replace(/\r\n /g, "");

describe("buildIcs", () => {
  it("writes a valid event with an organizer calendars can read", () => {
    const ics = unfold(buildIcs(event, new Date("2027-01-01T00:00:00Z")));
    expect(ics).toContain("PRODID:-//CalBuz//Booking//EN\r\n");
    expect(ics).toContain("UID:abc\r\n");
    expect(ics).toContain("DTSTART:20270105T090000Z\r\n");
    expect(ics).toContain("SUMMARY:Haircut\\, Glow\\; Salon\r\n");
    expect(ics).toContain('ORGANIZER;CN="Glow, Salon":mailto:bookings@example.com\r\n');
  });

  it("carries nothing of CalBuz's when white-labelled", () => {
    const ics = buildIcs({ ...event, organizer: null, unbranded: true });
    expect(ics).not.toMatch(/calbuz/i);
    expect(ics).not.toContain("ORGANIZER");
  });

  it("keeps every line within 75 bytes", () => {
    const ics = buildIcs({ ...event, description: "é".repeat(200) });
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});
