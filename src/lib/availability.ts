import { addDaysToKey, dateKeyInZone, diffDays, weekdayOfKey, zonedToUtc } from "./time";

/**
 * Slot engine. Pure: give it hours, holidays, existing bookings and "now",
 * and it returns the start times a client can book.
 *
 * Rules, in order:
 *  1. A holiday (closed) or a business-wide closed override closes the day for everyone.
 *  2. A business-wide override with hours replaces the business's weekly hours that day.
 *  3. A staff member's override replaces their hours that day; otherwise their own
 *     weekly hours, or the business's hours if they have none.
 *  4. The Friday prayer break is removed from Friday hours.
 *  5. A slot must fit the service length inside open hours, respect minimum notice
 *     and the booking window, and its buffered span must not overlap other bookings.
 *  6. Group services: bookings of the same service at the same start share seats.
 *  7. A service's weekly limit closes the rest of a full week; a person's daily
 *     limit takes them out of a day once they have that many bookings.
 *  8. Enough of the rooms and equipment the service needs must be free for the whole
 *     buffered span. Joining a class that is already on takes up nothing more.
 */

export interface WeeklyRange {
  weekday: number; // 0 = Sunday
  startMinute: number;
  endMinute: number;
}

export interface OverrideRange {
  date: string;
  closed: boolean;
  startMinute?: number | null;
  endMinute?: number | null;
}

export interface ResourceInput {
  /** null = the business itself, when it has no staff. */
  id: string | null;
  hours?: WeeklyRange[];
  overrides?: OverrideRange[];
  /** Most bookings this person takes a day (any service). */
  maxPerDay?: number | null;
  /** Round robin preference: higher goes first when several are free (default 1). */
  priority?: number;
}

export interface ExistingBooking {
  staffId: string | null;
  serviceId: string;
  start: Date;
  end: Date;
  bufferBeforeMinutes?: number;
  bufferAfterMinutes?: number;
}

/**
 * Time a connected calendar shows as busy. It blocks slots like a booking
 * but is not counted as one (daily limits, least-busy pick).
 */
export interface BusyBlock {
  /** Whose calendar; ignored when allResources is set. */
  staffId: string | null;
  /** A business-wide calendar: blocks every bookable person. */
  allResources?: boolean;
  start: Date;
  end: Date;
}

/** A room, chair or machine this service needs, which other visits may be using. */
export interface RoomNeed {
  name: string;
  /** How many the business has. */
  quantity: number;
  /** How many a visit of this service takes. */
  needed: number;
  /** When some are in use, buffers included. Everyone in a class shares one use. */
  uses: { start: Date; end: Date; needed: number }[];
}

export interface ServiceRules {
  id: string;
  durationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  capacity: number;
  maxPerDay?: number | null;
  maxPerWeek?: number | null;
}

export interface BusinessRules {
  timezone: string;
  minNoticeMinutes: number;
  bookingWindowDays: number;
  slotIncrementMinutes: number;
  fridayBreak?: { startMinute: number; endMinute: number } | null;
}

export interface AvailabilityInput {
  business: BusinessRules;
  service: ServiceRules;
  businessHours: WeeklyRange[];
  businessOverrides: OverrideRange[];
  /** Local date keys the business is closed (holidays). */
  closedDates: Iterable<string>;
  resources: ResourceInput[];
  bookings: ExistingBooking[];
  /** Busy times from connected calendars. */
  busy?: BusyBlock[];
  /** Rooms and equipment the service needs. */
  rooms?: RoomNeed[];
  /** Collective service: a time is open only when every resource is free, and all of them host it. */
  collective?: boolean;
  /** Starts of this service's bookings across the weeks shown, for the weekly limit. */
  serviceWeekStarts?: Date[];
  /** Bookings per person in the week being picked for (balanced round robin). Key "" = the business. */
  weekLoad?: Record<string, number>;
  /** Also list classes with no seats left, for a waiting list. They come with no one free and can't be picked. */
  showFull?: boolean;
  now: Date;
  fromDate: string;
  days: number;
}

export interface Slot {
  /** ISO instant */
  start: string;
  /** Minutes since local midnight */
  minute: number;
  /** Resources free at this time, in the order given. */
  resourceIds: (string | null)[];
  /** For group services: the most seats left across free resources. */
  seatsLeft: number;
}

export interface DayAvailability {
  date: string;
  slots: Slot[];
}

type Range = [number, number];

function normalizeRanges(ranges: Range[]): Range[] {
  const sorted = ranges.filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

function subtractRange(ranges: Range[], cut: Range): Range[] {
  const out: Range[] = [];
  for (const [s, e] of ranges) {
    if (cut[1] <= s || cut[0] >= e) {
      out.push([s, e]);
      continue;
    }
    if (cut[0] > s) out.push([s, cut[0]]);
    if (cut[1] < e) out.push([cut[1], e]);
  }
  return out;
}

function overrideRanges(overrides: OverrideRange[], date: string): Range[] | "closed" | null {
  const forDate = overrides.filter((o) => o.date === date);
  if (forDate.length === 0) return null;
  if (forDate.some((o) => o.closed)) return "closed";
  return normalizeRanges(
    forDate
      .filter((o) => o.startMinute != null && o.endMinute != null)
      .map((o) => [o.startMinute!, o.endMinute!] as Range),
  );
}

function weeklyRanges(hours: WeeklyRange[], weekday: number): Range[] {
  return normalizeRanges(
    hours.filter((h) => h.weekday === weekday).map((h) => [h.startMinute, h.endMinute] as Range),
  );
}

/** Open ranges (minutes since midnight) for one resource on one date. */
export function openRangesFor(
  input: Pick<AvailabilityInput, "business" | "businessHours" | "businessOverrides" | "closedDates">,
  resource: ResourceInput,
  date: string,
  closedSet: Set<string> = new Set(input.closedDates),
): Range[] {
  if (closedSet.has(date)) return [];
  const weekday = weekdayOfKey(date);

  const businessOverride = overrideRanges(input.businessOverrides, date);
  if (businessOverride === "closed") return [];

  let ranges: Range[];
  const staffOverride = resource.overrides ? overrideRanges(resource.overrides, date) : null;
  if (staffOverride === "closed") return [];
  if (staffOverride) {
    ranges = staffOverride;
  } else if (businessOverride) {
    ranges = businessOverride;
  } else if (resource.hours && resource.hours.length > 0) {
    ranges = weeklyRanges(resource.hours, weekday);
  } else {
    ranges = weeklyRanges(input.businessHours, weekday);
  }

  const brk = input.business.fridayBreak;
  if (weekday === 5 && brk && brk.endMinute > brk.startMinute) {
    ranges = subtractRange(ranges, [brk.startMinute, brk.endMinute]);
  }
  return ranges;
}

const MINUTE = 60_000;

/**
 * Cuts times out of busy blocks. A calendar may hand back neighbouring events as one block, so what's left of a block
 * stays busy.
 */
export function cutOut<T extends { start: Date; end: Date }>(blocks: T[], times: { start: Date; end: Date }[]): T[] {
  return times.reduce(
    (left, t) =>
      left.flatMap((b) => {
        if (t.end <= b.start || t.start >= b.end) return [b];
        return [
          ...(b.start < t.start ? [{ ...b, end: t.start }] : []),
          ...(t.end < b.end ? [{ ...b, start: t.end }] : []),
        ];
      }),
    blocks,
  );
}

/** Are enough of these free all the way from start to end (in ms)? */
export function roomFree(room: RoomNeed, start: number, end: number): boolean {
  const uses = room.uses.map((u) => ({ from: u.start.getTime(), to: u.end.getTime(), needed: u.needed })).filter((u) => u.from < end && start < u.to);
  // The most are in use when one of them starts, or when this visit does.
  const inUseAt = (t: number) => uses.reduce((n, u) => (u.from <= t && t < u.to ? n + u.needed : n), 0);
  const most = Math.max(0, ...uses.map((u) => inUseAt(Math.max(u.from, start))));
  return most + room.needed <= room.quantity;
}

/** The Monday that starts the week holding a local date key. */
export function weekStartKey(date: string): string {
  return addDaysToKey(date, -((weekdayOfKey(date) + 6) % 7));
}

/** Bookings that count toward a person's daily limit: real ones, not calendar busy time. */
export const countsAsBooking = (b: ExistingBooking) => b.serviceId !== "__calendar_busy__";

export function computeAvailability(input: AvailabilityInput): DayAvailability[] {
  const { business, service, now } = input;
  const tz = business.timezone;
  const closedSet = new Set(input.closedDates);
  const today = dateKeyInZone(now, tz);
  const lastDate = addDaysToKey(today, business.bookingWindowDays);
  const earliest = now.getTime() + business.minNoticeMinutes * MINUTE;
  const increment = Math.max(5, business.slotIncrementMinutes);
  const capacity = Math.max(1, service.capacity);

  const bookingsByResource = new Map<string | null, ExistingBooking[]>();
  for (const b of input.bookings) {
    const list = bookingsByResource.get(b.staffId) ?? [];
    list.push(b);
    bookingsByResource.set(b.staffId, list);
  }
  for (const b of input.busy ?? []) {
    const targets = b.allResources ? input.resources.map((r) => r.id) : [b.staffId];
    for (const id of targets) {
      const list = bookingsByResource.get(id) ?? [];
      list.push({ staffId: id, serviceId: "__calendar_busy__", start: b.start, end: b.end });
      bookingsByResource.set(id, list);
    }
  }

  const result: DayAvailability[] = [];
  for (let i = 0; i < input.days; i++) {
    const date = addDaysToKey(input.fromDate, i);
    if (diffDays(today, date) < 0 || diffDays(date, lastDate) < 0) {
      result.push({ date, slots: [] });
      continue;
    }

    if (service.maxPerDay != null) {
      const countToday = input.bookings.filter(
        (b) => b.serviceId === service.id && dateKeyInZone(b.start, tz) === date,
      ).length;
      if (countToday >= service.maxPerDay) {
        result.push({ date, slots: [] });
        continue;
      }
    }

    if (service.maxPerWeek != null && input.serviceWeekStarts) {
      const week = weekStartKey(date);
      const countWeek = input.serviceWeekStarts.filter((d) => weekStartKey(dateKeyInZone(d, tz)) === week).length;
      if (countWeek >= service.maxPerWeek) {
        result.push({ date, slots: [] });
        continue;
      }
    }

    const byMinute = new Map<number, Slot>();
    const full = new Map<number, Slot>();
    for (const resource of input.resources) {
      const own = bookingsByResource.get(resource.id) ?? [];
      if (resource.maxPerDay != null) {
        const that = own.filter((b) => countsAsBooking(b) && dateKeyInZone(b.start, tz) === date).length;
        if (that >= resource.maxPerDay) continue;
      }
      const ranges = openRangesFor(input, resource, date, closedSet);

      for (const [rangeStart, rangeEnd] of ranges) {
        for (let m = rangeStart; m + service.durationMinutes <= rangeEnd; m += increment) {
          const start = zonedToUtc(date, m, tz);
          const startMs = start.getTime();
          if (startMs < earliest) continue;
          const endMs = startMs + service.durationMinutes * MINUTE;
          const spanStart = startMs - service.bufferBeforeMinutes * MINUTE;
          const spanEnd = endMs + service.bufferAfterMinutes * MINUTE;

          let seatsTaken = 0;
          let blocked = false;
          for (const b of own) {
            const sameGroupSeat =
              capacity > 1 && b.serviceId === service.id && b.start.getTime() === startMs;
            if (sameGroupSeat) {
              seatsTaken++;
              continue;
            }
            const bStart = b.start.getTime() - (b.bufferBeforeMinutes ?? 0) * MINUTE;
            const bEnd = b.end.getTime() + (b.bufferAfterMinutes ?? 0) * MINUTE;
            if (spanStart < bEnd && bStart < spanEnd) {
              blocked = true;
              break;
            }
          }
          if (blocked) continue;
          if (seatsTaken === 0 && !(input.rooms ?? []).every((room) => roomFree(room, spanStart, spanEnd))) continue;
          const seatsLeft = capacity - seatsTaken;
          if (seatsLeft <= 0) {
            if (input.showFull) full.set(m, { start: start.toISOString(), minute: m, resourceIds: [], seatsLeft: 0 });
            continue;
          }
          const existing = byMinute.get(m);
          if (existing) {
            existing.resourceIds.push(resource.id);
            existing.seatsLeft = Math.max(existing.seatsLeft, seatsLeft);
          } else {
            byMinute.set(m, {
              start: start.toISOString(),
              minute: m,
              resourceIds: [resource.id],
              seatsLeft,
            });
          }
        }
      }
    }

    for (const [m, slot] of full) if (!byMinute.has(m)) byMinute.set(m, slot);
    let slots = [...byMinute.values()];
    if (input.collective) slots = slots.filter((slot) => slot.resourceIds.length === input.resources.length);
    result.push({ date, slots: slots.sort((a, b) => a.minute - b.minute) });
  }
  return result;
}

export type SlotPick = { ok: true; resourceId: string | null } | { ok: false };

/**
 * How "anyone available" is assigned: the least busy that day (default),
 * round robin taking turns (resources come pre-rotated), or round robin
 * balanced on bookings that week. Round robin prefers higher priority first.
 */
export type AssignMode = "least_busy" | "rotate" | "balanced";

/**
 * Checks one requested start time against live availability and picks who
 * takes it. With preferredResourceId set, only that resource is accepted.
 */
export function pickResourceForSlot(
  input: Omit<AvailabilityInput, "fromDate" | "days">,
  startIso: string,
  preferredResourceId?: string | null,
  mode: AssignMode | boolean = "least_busy",
): SlotPick {
  const assign: AssignMode = mode === true ? "rotate" : mode === false ? "least_busy" : mode;
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) return { ok: false };
  const date = dateKeyInZone(start, input.business.timezone);
  const [day] = computeAvailability({ ...input, showFull: false, fromDate: date, days: 1 });
  const slot = day?.slots.find((s) => s.start === start.toISOString());
  if (!slot) return { ok: false };
  // Everyone hosts a collective booking; the first person leads it.
  if (input.collective) return { ok: true, resourceId: input.resources[0]?.id ?? null };
  if (preferredResourceId) {
    return slot.resourceIds.includes(preferredResourceId)
      ? { ok: true, resourceId: preferredResourceId }
      : { ok: false };
  }
  // A class that's already on fills up before someone else starts a second one next to it.
  const on = slot.resourceIds.filter((id) => hasClass(input, id, start));
  const free = on.length ? on : slot.resourceIds;
  if (assign === "least_busy") {
    return { ok: true, resourceId: pickLeastBusy(free, input.bookings, date, input.business.timezone) };
  }
  // Round robin: only the highest priority among the free people, kept in the given (rotated) order.
  const priorityOf = (id: string | null) => input.resources.find((r) => r.id === id)?.priority ?? 1;
  const top = Math.max(...free.map(priorityOf));
  const pool = free.filter((id) => priorityOf(id) === top);
  if (assign === "rotate") return { ok: true, resourceId: pool[0] ?? null };
  const load = (id: string | null) => input.weekLoad?.[id ?? ""] ?? 0;
  // Fewest bookings this week; ties keep the rotation order.
  const best = pool.reduce((a, b) => (load(b) < load(a) ? b : a), pool[0] ?? null);
  return { ok: true, resourceId: best };
}

/** Does this person already have a class of this service at this time? */
export const hasClass = (input: Pick<AvailabilityInput, "service" | "bookings">, id: string | null, start: Date) =>
  input.service.capacity > 1 &&
  input.bookings.some((b) => b.staffId === id && b.serviceId === input.service.id && b.start.getTime() === start.getTime());

/** "Anyone available": choose the free resource with the fewest bookings that day. */
function pickLeastBusy(
  ids: (string | null)[],
  bookings: ExistingBooking[],
  date: string,
  tz: string,
): string | null {
  let best = ids[0] ?? null;
  let bestCount = Infinity;
  for (const id of ids) {
    const count = bookings.filter(
      (b) => b.staffId === id && dateKeyInZone(b.start, tz) === date,
    ).length;
    if (count < bestCount) {
      best = id;
      bestCount = count;
    }
  }
  return best;
}

/** What the public booking page needs: no internal staff ids. */
export function toPublicDays(days: DayAvailability[]): PublicDay[] {
  return days.map((d) => ({
    date: d.date,
    slots: d.slots.map((s) => ({ start: s.start, seatsLeft: s.seatsLeft })),
  }));
}

export interface PublicDay {
  date: string;
  slots: { start: string; seatsLeft: number }[];
}
