import type { NextRequest } from "next/server";
import { db } from "@/db";
import { computeAvailability, toPublicDays } from "@/lib/availability";
import { dateKeyInZone, isDateKey } from "@/lib/time";
import { loadAvailabilityInput } from "@/server/availability";
import { resolveBookingTarget } from "@/server/public";

/**
 * GET /api/availability?b=<business slug>&s=<service slug>&staff=<id>&from=YYYY-MM-DD&days=14
 * or ?link=<single-use token> instead of b and s.
 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const target = await resolveBookingTarget({ business: q.get("b"), service: q.get("s"), link: q.get("link"), pack: q.get("pack") });
  if (!target) return Response.json({ error: "not_found" }, { status: 404 });
  const { business, service } = target;

  const now = new Date();
  const from = q.get("from");
  const fromDate = from && isDateKey(from) ? from : dateKeyInZone(now, business.timezone);
  const days = Math.min(Math.max(Number(q.get("days")) || 14, 1), 31);
  const staffId = q.get("staff") || null;

  const input = await loadAvailabilityInput(db, business, service, fromDate, days, now, staffId);
  return Response.json(
    { timezone: business.timezone, days: toPublicDays(computeAvailability(input)) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
