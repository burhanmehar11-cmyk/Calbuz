import type { Business, Service } from "@/db/schema";

// Paddle stores Pro as starter and Team as business. Read the workspace on every request.
type Account = Pick<Business, "plan">;
export const hasPro = ({ plan }: Account) => plan === "starter" || plan === "business";
export const hasTeam = ({ plan }: Account) => plan === "business";
export const STAFF_LIMIT = 5;
export const PACKAGE_LIMIT = 100;
export const upgradeUrl = (plan: "pro" | "team" = "pro") => `/app/settings/billing?plan=${plan}`;

// Preserve saved settings across a downgrade without applying paid options at runtime.
export function effectiveBusiness(b: Business): Business {
  return {
    ...b,
    clinicQueueEnabled: hasTeam(b) && b.clinicQueueEnabled,
    allowPayAtVisit: hasPro(b) && b.allowPayAtVisit,
    paymentInstructions: hasPro(b) ? b.paymentInstructions : null,
  };
}

// Never silently publish a different service or drop a required deposit.
export function needsPro(s: Pick<Service, "kind" | "locationKind" | "depositMinor">) {
  return s.kind === "package" || s.depositMinor > 0 || s.locationKind === "zoom" || s.locationKind === "google_meet";
}
export function canOffer(b: Account, s: Parameters<typeof needsPro>[0]) {
  return hasPro(b) || !needsPro(s);
}
