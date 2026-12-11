import { getBookingByToken } from "@/server/bookings";
import { bookingIcs } from "@/server/email";

export async function GET(_req: Request, ctx: RouteContext<"/b/[token]/invite.ics">) {
  const { token } = await ctx.params;
  const data = await getBookingByToken(token);
  if (!data || data.booking.status === "cancelled") return new Response("Not found", { status: 404 });
  return new Response(bookingIcs(data), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="booking-${data.booking.code}.ics"`,
      "Cache-Control": "no-store",
    },
  });
}
