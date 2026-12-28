import { computeAvailability, countsAsBooking, hasClass, openRangesFor, roomFree, weekStartKey, type AvailabilityInput } from "./availability";
import { addDaysToKey, dateKeyInZone, diffDays, formatMinutes, minutesInZone, weekdayOfKey } from "./time";

/**
 * "Why is this time unavailable?" A read-only explanation that reruns the same
 * slot engine as the booking page, then walks the rules in the engine's order
 * to name the ones that block the time. Never reserves anything.
 */

export type CheckState = "pass" | "fail" | "info";
export interface SlotCheck {
  id: string;
  label: string;
  state: CheckState;
  detail: string;
}
export interface SlotExplanation {
  available: boolean;
  /** Times the engine offers that day, as minutes since local midnight (for "nearest open times"). */
  openMinutes: number[];
  checks: SlotCheck[];
}

const MINUTE = 60_000;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function explainSlot(input: AvailabilityInput, start: Date): SlotExplanation {
  const { business, service, now } = input;
  const tz = business.timezone;
  const date = dateKeyInZone(start, tz);
  const minute = minutesInZone(start, tz);
  const today = dateKeyInZone(now, tz);
  const checks: SlotCheck[] = [];
  const add = (id: string, label: string, state: CheckState, detail: string) => checks.push({ id, label, state, detail });

  const day = computeAvailability({ ...input, fromDate: date, days: 1 })[0];
  const slot = day?.slots.find((s) => s.start === start.toISOString());
  const available = !!slot;

  add(
    "zone",
    "Time zone",
    "info",
    `${date} ${formatMinutes(minute)} in ${tz} (${WEEKDAYS[weekdayOfKey(date)]}) = ${start.toISOString().slice(0, 16).replace("T", " ")} UTC.`,
  );

  const lastDate = addDaysToKey(today, business.bookingWindowDays);
  const inWindow = diffDays(today, date) >= 0 && diffDays(date, lastDate) >= 0;
  add(
    "window",
    "Booking window",
    inWindow ? "pass" : "fail",
    inWindow
      ? `Within the next ${business.bookingWindowDays} days.`
      : diffDays(today, date) < 0
        ? "This date has passed."
        : `More than ${business.bookingWindowDays} days ahead.`,
  );

  const earliest = now.getTime() + business.minNoticeMinutes * MINUTE;
  add(
    "notice",
    "Minimum notice",
    start.getTime() >= earliest ? "pass" : "fail",
    start.getTime() >= earliest
      ? `At least ${business.minNoticeMinutes} minutes away.`
      : `Needs ${business.minNoticeMinutes} minutes' notice; this time is too soon.`,
  );

  const increment = Math.max(5, business.slotIncrementMinutes);
  const closedSet = new Set(input.closedDates);
  if (closedSet.has(date)) add("holiday", "Holidays", "fail", "The business is closed for a holiday on this date.");

  const brk = business.fridayBreak;
  const end = minute + service.durationMinutes;
  if (weekdayOfKey(date) === 5 && brk && minute < brk.endMinute && brk.startMinute < end) {
    add("break", "Friday break", "fail", `Overlaps the Friday break ${formatMinutes(brk.startMinute)}–${formatMinutes(brk.endMinute)}.`);
  }

  if (service.maxPerDay != null) {
    const count = input.bookings.filter((b) => b.serviceId === service.id && dateKeyInZone(b.start, tz) === date).length;
    add(
      "daily_limit",
      "Daily limit",
      count >= service.maxPerDay ? "fail" : "pass",
      `${count} of ${service.maxPerDay} bookings for this service that day.`,
    );
  }

  if (service.maxPerWeek != null && input.serviceWeekStarts) {
    const week = weekStartKey(date);
    const count = input.serviceWeekStarts.filter((d) => weekStartKey(dateKeyInZone(d, tz)) === week).length;
    add(
      "weekly_limit",
      "Weekly limit",
      count >= service.maxPerWeek ? "fail" : "pass",
      `${count} of ${service.maxPerWeek} bookings for this service in the week starting ${week}.`,
    );
  }

  if (input.resources.length === 0) {
    add("people", "Who can take it", "fail", "No active person is assigned to this service.");
  }
  const capacity = Math.max(1, service.capacity);
  for (const resource of input.resources) {
    const who = resource.id === null ? "The business" : `Person ${resource.id.slice(0, 8)}`;
    if (resource.maxPerDay != null) {
      const that = input.bookings.filter((b) => b.staffId === resource.id && countsAsBooking(b) && dateKeyInZone(b.start, tz) === date).length;
      if (that >= resource.maxPerDay) {
        add(`cap_${resource.id ?? "business"}`, `${who}: daily cap`, "fail", `Already has ${that} of ${resource.maxPerDay} bookings that day.`);
        continue;
      }
    }
    const ranges = openRangesFor(input, resource, date, closedSet);
    const inside = ranges.find(([s, e]) => minute >= s && end <= e);
    if (!inside) {
      add(
        `hours_${resource.id ?? "business"}`,
        `${who}: hours`,
        "fail",
        ranges.length === 0
          ? "Closed all day (no hours, or a closed date)."
          : `Open ${ranges.map(([s, e]) => `${formatMinutes(s)}–${formatMinutes(e)}`).join(", ")}; a ${service.durationMinutes}-minute visit at this time doesn't fit.`,
      );
      continue;
    }
    if ((minute - inside[0]) % increment !== 0) {
      add(
        `grid_${resource.id ?? "business"}`,
        `${who}: time grid`,
        "fail",
        `Times start every ${increment} minutes from ${formatMinutes(inside[0])}.`,
      );
      continue;
    }
    const spanStart = start.getTime() - service.bufferBeforeMinutes * MINUTE;
    const spanEnd = start.getTime() + service.durationMinutes * MINUTE + service.bufferAfterMinutes * MINUTE;
    let seats = 0;
    let clash = 0;
    for (const b of input.bookings) {
      if (b.staffId !== resource.id) continue;
      if (capacity > 1 && b.serviceId === service.id && b.start.getTime() === start.getTime()) {
        seats++;
        continue;
      }
      const bStart = b.start.getTime() - (b.bufferBeforeMinutes ?? 0) * MINUTE;
      const bEnd = b.end.getTime() + (b.bufferAfterMinutes ?? 0) * MINUTE;
      if (spanStart < bEnd && bStart < spanEnd) clash++;
    }
    if (clash > 0) {
      add(
        `busy_${resource.id ?? "business"}`,
        `${who}: busy`,
        "fail",
        `${clash} existing booking${clash === 1 ? "" : "s"} overlap${clash === 1 ? "s" : ""} this time, including buffers (${service.bufferBeforeMinutes} min before, ${service.bufferAfterMinutes} min after).`,
      );
    } else if (seats >= capacity) {
      add(`seats_${resource.id ?? "business"}`, `${who}: seats`, "fail", `All ${capacity} seats are taken.`);
    } else {
      add(`free_${resource.id ?? "business"}`, `${who}: free`, "pass", capacity > 1 ? `${capacity - seats} of ${capacity} seats left.` : "Open and free at this time.");
    }
  }

  const on = input.resources.some((r) => hasClass(input, r.id, start));
  for (const [i, room] of (input.rooms ?? []).entries()) {
    const free = on || roomFree(room, start.getTime() - service.bufferBeforeMinutes * MINUTE, start.getTime() + (service.durationMinutes + service.bufferAfterMinutes) * MINUTE);
    add(
      `room_${i}`,
      `Room or equipment: ${room.name}`,
      free ? "pass" : "fail",
      on ? "A class is already on then, and it has its place." : `A visit needs ${room.needed} of ${room.quantity}. ${free ? "Enough are free." : "Other visits are using too many, breaks included."}`,
    );
  }

  add(
    "result",
    "Booking page",
    available ? "pass" : "fail",
    available ? "The booking page offers this time." : "The booking page does not offer this time.",
  );
  return { available, openMinutes: day?.slots.map((s) => s.minute) ?? [], checks };
}
