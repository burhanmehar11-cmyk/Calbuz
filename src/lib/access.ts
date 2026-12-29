import type { Business, Service } from "@/db/schema";

// Paddle stores Pro as starter and Team as business. Read the workspace on every request.
type Account = Pick<Business, "plan"> & Partial<Pick<Business, "trialEndsAt" | "paddleSubscriptionId">>;
export const onTrial = (b: Account, now = Date.now()) =>
  b.plan === "free" && !b.paddleSubscriptionId && !!b.trialEndsAt && b.trialEndsAt.getTime() > now;
export const displayPlan = (b: Account) => onTrial(b) ? "starter" : b.plan;
export const hasPro = (b: Account) => b.plan === "starter" || b.plan === "business" || onTrial(b);
export const hasTeam = ({ plan }: Account) => plan === "business";
export const planTier = (b: Account): "free" | "pro" | "team" => (hasTeam(b) ? "team" : hasPro(b) ? "pro" : "free");
export const STAFF_LIMIT = 5;
/** Active staff a workspace may have: CalBuz staff can raise it per workspace. */
export const staffLimit = (b: { staffLimit?: number | null }) => b.staffLimit ?? STAFF_LIMIT;
export const PACKAGE_LIMIT = 100;
export const upgradeUrl = (plan: "pro" | "team" = "pro") => `/app/settings/billing?plan=${plan}`;

// Preserve saved settings across a downgrade without applying paid options at runtime.
export function effectiveBusiness(b: Business): Business {
  return {
    ...b,
    roundRobin: hasTeam(b) && b.roundRobin,
    brandColor: hasPro(b) ? b.brandColor : null,
    brandHeadline: hasPro(b) ? b.brandHeadline : null,
    automaticReminders: hasPro(b) && b.automaticReminders && b.reminderCredits > 0,
    clinicQueueEnabled: hasTeam(b) && b.clinicQueueEnabled,
    allowPayAtVisit: hasPro(b) && b.allowPayAtVisit,
    paymentInstructions: hasPro(b) ? b.paymentInstructions : null,
    reviews: hasPro(b) ? b.reviews : null,
    invoicing: hasPro(b) ? b.invoicing : null,
    commission: hasTeam(b) ? b.commission : null,
    dashboardBrand: hasTeam(b) && b.dashboardBrand,
    pageLanguages: hasPro(b) ? b.pageLanguages : b.pageLanguages?.slice(0, 1) ?? null,
    // Cards that were sold keep working: people paid for them.
    giftCards: b.giftCards && { ...b.giftCards, selling: hasPro(b) && b.giftCards.selling },
  };
}

// Never silently publish a different service or drop a required deposit.
export function needsPro(s: Pick<Service, "kind" | "locationKind" | "depositMinor">) {
  return s.kind === "package" || s.depositMinor > 0 || s.locationKind === "zoom";
}
export function canOffer(b: Account, s: Parameters<typeof needsPro>[0]) {
  return hasPro(b) || !needsPro(s);
}

type Connection = { id: string; provider: string; staffId: string | null; createdAt: Date };
export const calendarProvider = (p: string) => p === "google_calendar" || p === "outlook_calendar";

// The same oldest workspace calendar stays selected on every read after a downgrade.
// A broken connection still occupies its slot so reconnecting cannot switch accounts.
export function enabledConnections<T extends Connection>(business: Account, rows: T[]) {
  if (hasTeam(business)) return rows;
  const shared = rows.filter((row) => !row.staffId);
  if (hasPro(business)) return shared;
  return shared.filter((row) => calendarProvider(row.provider))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id)).slice(0, 1);
}
