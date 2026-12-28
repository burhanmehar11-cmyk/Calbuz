import type { NextRequest } from "next/server";
import { db } from "@/db";
import { computeAvailability, toPublicDays } from "@/lib/availability";
import { dateKeyInZone, isDateKey } from "@/lib/time";
import { loadAvailabilityInput } from "@/server/availability";
import { resolveBookingTarget } from "@/server/public";
import { waitlistOn } from "@/server/waitlist";
import { getBookingByToken } from "@/server/bookings";
import { clientChange, policyOf } from "@/lib/booking-policy";
import { durationChoices } from "@/lib/booking-options";
import { extrasMinutes, extrasOf, pickExtras } from "@/lib/extras";
import type { Business, Service } from "@/db/schema";

/**
 * GET /api/availability?b=<business slug>&s=<service slug>&staff=<id>&from=YYYY-MM-DD&days=14
 * or ?link=<single-use token> instead of b and s,
 * or ?reschedule=<booking manage token>: times to move that booking to.
 * &m=<member link token>: a member (members-only services).
 * &len=<minutes>: one of the service's lengths (a moved booking keeps its own).
 * &x=<id:quantity,…>: extras, which can make the visit longer.
 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const now = new Date();
  const moving = q.get("reschedule");
  let exclude: { id: string; start: Date; end: Date } | null = null;
  let target: { business: Business; service: Service } | null;
  let showFull = false;
  if (moving) {
    const data = await getBookingByToken(moving);
    if (!data) return Response.json({ error: "not_found" }, { status: 404 });
    if (!clientChange("reschedule", policyOf(data.business), data.booking, now).ok) {
      return Response.json({ error: "not_allowed" }, { status: 403 });
    }
    target = data;
    exclude = { id: data.booking.id, start: data.booking.startAt, end: data.booking.endAt };
  } else {
    target = await resolveBookingTarget({ business: q.get("b"), service: q.get("s"), link: q.get("link"), pack: q.get("pack"), member: q.get("m") });
    // Classes with no seats left, to wait for.
    showFull = !!target && !q.get("link") && !q.get("pack") && waitlistOn(target.business, target.service);
  }
  if (!target) return Response.json({ error: "not_found" }, { status: 404 });
  const { business, service } = target;

  const from = q.get("from");
  const fromDate = from && isDateKey(from) ? from : dateKeyInZone(now, business.timezone);
  const days = Math.min(Math.max(Number(q.get("days")) || 14, 1), 31);
  const staffId = q.get("staff") || null;

  const len = Number(q.get("len"));
  const extras = q.get("pack") ? [] : (pickExtras(extrasOf(service, business), q.get("x")) ?? []);
  const durationMinutes = exclude
    ? Math.round((exclude.end.getTime() - exclude.start.getTime()) / 60_000)
    : (durationChoices(service, business).includes(len) ? len : service.durationMinutes) + extrasMinutes(extras);
  const input = await loadAvailabilityInput(db, business, service, fromDate, days, now, staffId, { exclude, durationMinutes });
  return Response.json(
    { timezone: business.timezone, days: toPublicDays(computeAvailability({ ...input, showFull })) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
