import { after } from "next/server";
import { getBookingByToken } from "@/server/bookings";
import { kickDispatch } from "@/server/message-jobs";
import { patientQueueState } from "@/server/queue";

/**
 * Live queue for one booking, polled by the patient's booking page.
 * The manage token is the only key; the answer holds ticket numbers and
 * times, never another patient's details.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/queue/[token]">) {
  const { token } = await ctx.params;
  const data = await getBookingByToken(token);
  if (!data?.business.clinicQueueEnabled) return Response.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  const state = await patientQueueState(data.booking, data.business);
  // Patients waiting keep the turn alerts moving between scheduler runs (throttled per business).
  if (state.phase === "live") after(() => kickDispatch(data.business.id));
  return Response.json(state, { headers: { "Cache-Control": "no-store" } });
}
