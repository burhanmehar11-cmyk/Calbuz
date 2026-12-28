import { describe, expect, it } from "vitest";
import { headerName, liveDomain, mix, rgba, whiteLabel, whiteLabelEmail } from "./white-label";

const free = { plan: "free" as const, trialEndsAt: null, paddleSubscriptionId: null };
const trial = { ...free, trialEndsAt: new Date(Date.now() + 86_400_000) };
const pro = { ...free, plan: "starter" as const };
const domain = { customDomain: "book.example.com", customDomainLiveAt: new Date() };

describe("white label", () => {
  it("covers Pro, Team and the free month on pages, and only paid plans in emails", () => {
    expect([free, trial, pro].map(whiteLabel)).toEqual([false, true, true]);
    expect([free, trial, pro].map(whiteLabelEmail)).toEqual([false, false, true]);
  });

  it("uses the booking domain only while it is live and the plan includes it", () => {
    expect(liveDomain({ ...pro, ...domain })).toBe("book.example.com");
    expect(liveDomain({ ...pro, ...domain, customDomainLiveAt: null })).toBeNull();
    expect(liveDomain({ ...free, ...domain })).toBeNull();
    expect(liveDomain(pro)).toBeNull();
  });

  it("keeps names from breaking out of a header", () => {
    expect(headerName('Glow "Salon" <x@y.z>\r\nBcc: a@b.c')).toBe("Glow Salon x@y.zBcc: a@b.c");
  });

  it("mixes colours", () => {
    expect(mix("#000000", "#FFFFFF", 0)).toBe("#000000");
    expect(mix("#000000", "#FFFFFF", 0.5)).toBe("#808080");
    expect(mix("#0F766E", "#FFFFFF", 1)).toBe("#FFFFFF");
    expect(rgba("#3B35E1", 0.28)).toBe("rgba(59,53,225,0.28)");
  });
});
