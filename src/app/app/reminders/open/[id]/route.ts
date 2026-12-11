import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookings, clients, services } from "@/db/schema";
import { requireBusiness } from "@/server/auth";
import { bookingVars, loadTemplates, messageLink } from "@/server/messages";

/**
 * Marks a reminder as opened, then hands off to WhatsApp with the message typed.
 * We can't know if the owner pressed send; "Opened" is the honest status.
 */
export async function GET(_req: Request, ctx: RouteContext<"/app/reminders/open/[id]">) {
  const { id } = await ctx.params;
  const { business } = await requireBusiness();
  const [row] = await db
    .select({ booking: bookings, client: clients, service: services })
    .from(bookings)
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .where(and(eq(bookings.id, id), eq(bookings.businessId, business.id)))
    .limit(1);
  if (!row) return new Response("Not found", { status: 404 });

  await db.update(bookings).set({ reminderOpenedAt: new Date() }).where(eq(bookings.id, row.booking.id));
  const templates = await loadTemplates(business.id);
  const link = messageLink(
    "reminder",
    bookingVars(business, row.service, row.booking, row.client),
    row.client.phone,
    templates,
    business.defaultLanguage,
  );
  return Response.redirect(link, 302);
}
