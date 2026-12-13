import { hasPro } from "@/lib/access";
import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { messageTemplates, type Business, type Booking, type Client, type Language, type Service, type TemplateKey } from "@/db/schema";
import { formatMoney } from "@/lib/money";
import { formatDate, formatTime } from "@/lib/time";
import { renderTemplate, resolveTemplate, waLink, type TemplateVars } from "@/lib/whatsapp";

export function appUrl(path = "") {
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}${path}`;
}

export const bookingPageUrl = (business: Pick<Business, "slug">) => appUrl(`/${business.slug}`);
export const manageUrl = (booking: Pick<Booking, "manageToken">) => appUrl(`/b/${booking.manageToken}`);

export async function loadTemplates(business: Business) {
  if (!hasPro(business)) return [];
  return db.select().from(messageTemplates).where(eq(messageTemplates.businessId, business.id));
}

export function bookingVars(
  business: Business,
  service: Service,
  booking: Booking,
  client?: Client | null,
): TemplateVars {
  return {
    name: client?.name.split(" ")[0],
    business: business.name,
    service: service.name,
    date: formatDate(booking.startAt, business.timezone),
    time: formatTime(booking.startAt, business.timezone),
    code: String(booking.code),
    link: manageUrl(booking),
    amount: formatMoney(Math.max(0, booking.amountDueMinor - booking.amountPaidMinor), business.currency),
    payment_link: business.paymentInstructions ?? manageUrl(booking),
  };
}

export type SavedTemplates = Awaited<ReturnType<typeof loadTemplates>>;

/** A ready-to-tap wa.me link for one message. */
export function messageLink(
  key: TemplateKey,
  vars: TemplateVars,
  to: string | null | undefined,
  saved: SavedTemplates,
  language: Language,
) {
  const text = renderTemplate(resolveTemplate(key, language, saved), vars);
  return waLink(text, to ?? undefined);
}
