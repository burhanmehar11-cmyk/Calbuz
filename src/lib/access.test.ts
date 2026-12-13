import { describe, expect, it } from "vitest";
import type { Business } from "@/db/schema";
import { canOffer, effectiveBusiness, hasPro, hasTeam } from "./access";

const basic = { kind: "one_on_one", locationKind: "in_person", depositMinor: 0 } as const;

describe.each([
  ["free", false, false],
  ["starter", true, false],
  ["business", true, true],
] as const)("%s plan", (plan, pro, team) => {
  const account = { plan };
  it("keeps individual and group scheduling available", () => {
    expect(canOffer(account, basic)).toBe(true);
    expect(canOffer(account, { ...basic, kind: "group" })).toBe(true);
  });

  it("requires Pro or higher for advanced scheduling", () => {
    expect(hasPro(account)).toBe(pro);
    expect(canOffer(account, { ...basic, depositMinor: 100 })).toBe(pro);
    expect(canOffer(account, { ...basic, kind: "package" })).toBe(pro);
    expect(canOffer(account, { ...basic, locationKind: "zoom" })).toBe(pro);
    expect(canOffer(account, { ...basic, locationKind: "google_meet" })).toBe(true);
  });

  it("only applies saved settings when included in the current plan", () => {
    const saved = { plan, clinicQueueEnabled: true, allowPayAtVisit: true, paymentInstructions: "Pay by transfer" } as Business;
    const current = effectiveBusiness(saved);
    expect(hasTeam(account)).toBe(team);
    expect(current.clinicQueueEnabled).toBe(team);
    expect(current.allowPayAtVisit).toBe(pro);
    expect(current.paymentInstructions).toBe(pro ? saved.paymentInstructions : null);
    expect(saved.clinicQueueEnabled).toBe(true);
  });
});
