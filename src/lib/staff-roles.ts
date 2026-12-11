import type { StaffRole } from "@/db/schema";

/**
 * What each CalBuz staff role may do. Checked on the server for every page,
 * action and route handler under /admin; the sidebar only hides what this denies.
 * Customer owners have no entry here and so no access at all.
 */
export const PERMISSIONS = [
  "overview.view",
  "customers.view",
  "customers.reveal", // show an owner's full email, with a logged reason
  "bookings.view",
  "bookings.diagnose", // read-only slot explanation
  "activity.view",
  "audit.view", // staff audit and security views
  "health.view",
  "billing.view",
  "notes.write",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL = new Set<Permission>(PERMISSIONS);

export const ROLE_PERMISSIONS: Record<StaffRole, ReadonlySet<Permission>> = {
  owner: ALL,
  operations: new Set([
    "overview.view",
    "customers.view",
    "bookings.view",
    "bookings.diagnose",
    "activity.view",
    "health.view",
    "notes.write",
  ]),
  support: new Set([
    "overview.view",
    "customers.view",
    "customers.reveal",
    "bookings.view",
    "bookings.diagnose",
    "activity.view",
    "notes.write",
  ]),
  finance: new Set(["overview.view", "customers.view", "billing.view", "activity.view"]),
  // Aggregates only: no customer or booking records.
  analyst: new Set(["overview.view"]),
};

export function roleCan(role: StaffRole | null | undefined, permission: Permission): boolean {
  return !!role && ROLE_PERMISSIONS[role].has(permission);
}

export const ROLE_LABELS: Record<StaffRole, string> = {
  owner: "Platform owner",
  operations: "Operations",
  support: "Support",
  finance: "Finance",
  analyst: "Analyst",
};
