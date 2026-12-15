import { describe, expect, it } from "vitest";
import { dueReminder, followUpDue, formatLead, parseReminderSettings, reminderKey, renderEmail } from "./email-reminders";

const H = 3_600_000;
const now = new Date("2026-12-15T10:00:00Z");
const at = (h: number) => new Date(now.getTime() + h * H);
const form = (fields: Record<string, string | string[]>) => ({
  getAll: (k: string) => [fields[k] ?? []].flat(),
  get: (k: string) => (Array.isArray(fields[k]) ? fields[k][0] : (fields[k] ?? null)),
});

describe("dueReminder", () => {
  const two = [{ minutesBefore: 1440 }, { minutesBefore: 60 }];
  it("sends the day-before reminder once it's due", () => {
    const r = dueReminder(two, { startAt: at(20), createdAt: at(-48) }, new Set(), now);
    expect(r.send?.minutesBefore).toBe(1440);
    expect(dueReminder(two, { startAt: at(20), createdAt: at(-48) }, new Set([reminderKey(1440)]), now).send).toBeNull();
  });
  it("sends only the closest when several are due, skipping the rest", () => {
    const r = dueReminder(two, { startAt: at(0.5), createdAt: at(-48) }, new Set(), now);
    expect(r.send?.minutesBefore).toBe(60);
    expect(r.skip.map((s) => s.minutesBefore)).toEqual([1440]);
  });
  it("waits for the closer reminder when booked inside the earlier one's window", () => {
    const r = dueReminder(two, { startAt: at(3), createdAt: at(-2) }, new Set(), now);
    expect(r.send).toBeNull();
    expect(r.skip.map((s) => s.minutesBefore)).toEqual([1440]);
  });
  it("still sends a single reminder for a late booking, but not in its first hour", () => {
    const one = [{ minutesBefore: 1440 }];
    expect(dueReminder(one, { startAt: at(5), createdAt: at(-2) }, new Set(), now).send?.minutesBefore).toBe(1440);
    expect(dueReminder(one, { startAt: at(5), createdAt: at(-0.5) }, new Set(), now).send).toBeNull();
  });
  it("nothing for past bookings", () => {
    expect(dueReminder(two, { startAt: at(-1), createdAt: at(-48) }, new Set(), now).send).toBeNull();
  });
});

describe("followUpDue", () => {
  it("after the delay, but not for old visits", () => {
    const f = { minutesAfter: 120 };
    expect(followUpDue(f, at(-3), now)).toBe(true);
    expect(followUpDue(f, at(-1), now)).toBe(false);
    expect(followUpDue(f, at(-100), now)).toBe(false);
    expect(followUpDue(null, at(-3), now)).toBe(false);
  });
});

describe("text", () => {
  it("fills tags and drops unknown ones", () => {
    expect(renderEmail("Hi [name], see you [date] [nope] at [time].", { name: "Sara", date: "Tue", time: "3 PM" })).toBe("Hi Sara, see you Tue at 3 PM.");
  });
  it("formats lead times", () => {
    expect([15, 60, 120, 1440, 2880, 10080].map(formatLead)).toEqual(["15 minutes", "1 hour", "2 hours", "1 day", "2 days", "1 week"]);
  });
});

describe("parseReminderSettings", () => {
  it("Pro: several reminders with wording, and a follow-up", () => {
    const r = parseReminderSettings(
      form({ minutesBefore: ["60", "1440", "off"], subject: ["Soon!", "", ""], message: ["", "See you [date]", ""], followUpAfter: "1440", followUpMessage: "Thanks!" }),
      true,
    );
    expect(r).toEqual({
      reminders: [
        { minutesBefore: 1440, subject: null, message: "See you [date]" },
        { minutesBefore: 60, subject: "Soon!", message: null },
      ],
      followUp: { minutesAfter: 1440, subject: null, message: "Thanks!" },
    });
  });
  it("Free: one reminder at any time, no wording or follow-up", () => {
    expect(parseReminderSettings(form({ minutesBefore: ["120"] }), false)).toEqual({
      reminders: [{ minutesBefore: 120, subject: null, message: null }],
      followUp: null,
    });
    expect(parseReminderSettings(form({ minutesBefore: ["120", "1440"] }), false)).toHaveProperty("error");
    expect(parseReminderSettings(form({ minutesBefore: ["120"], followUpAfter: "60" }), false)).toHaveProperty("error");
  });
  it("rejects repeated times", () => {
    expect(parseReminderSettings(form({ minutesBefore: ["60", "60"] }), true)).toHaveProperty("error");
  });
});
