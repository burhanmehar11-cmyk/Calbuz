import { hasPro } from "@/lib/access";
import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { messageTemplates, type Business, type Booking, type Client, type Language, type Service, type TemplateKey } from "@/db/schema";
import { formatMoney } from "@/lib/money";
import { formatDate, formatTime } from "@/lib/time";
import { renderTemplate, resolveTemplate, waLink, type TemplateVars } from "@/lib/whatsapp";
import { liveDomain } from "@/lib/white-label";

export function appUrl(path = "") {
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}${path}`;
}

type LinkBusiness = Pick<Business, "slug" | "plan" | "trialEndsAt" | "paddleSubscriptionId" | "customDomain" | "customDomainLiveAt">;

/**
 * A link for the business's clients: on its own booking domain while that is live (Pro), else on CalBuz's.
 * src/proxy.ts lists the paths a booking domain serves.
 */
export function clientUrl(business: LinkBusiness, path = "") {
  const domain = liveDomain(business);
  return domain ? `https://${domain}${path}` : appUrl(path);
}

/** The main booking page: the domain itself, or calbuz.com/slug. */
export const bookingPageUrl = (business: LinkBusiness) => clientUrl(business, liveDomain(business) ? "" : `/${business.slug}`);
export const manageUrl = (business: LinkBusiness, booking: Pick<Booking, "manageToken">) => clientUrl(business, `/b/${booking.manageToken}`);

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
    link: manageUrl(business, booking),
    amount: formatMoney(Math.max(0, booking.amountDueMinor - booking.amountPaidMinor), business.currency),
    payment_link: business.paymentInstructions ?? manageUrl(business, booking),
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
