import { describe, expect, it } from "vitest";
import { effectiveBusiness } from "./access";
import type { Business } from "@/db/schema";
import { dashboardColours } from "./dashboard-brand";

describe("your brand in the dashboard", () => {
  it("is on Team only, and waits through a downgrade", () => {
    const on = (plan: string, trialEndsAt: Date | null = null) =>
      effectiveBusiness({ plan, trialEndsAt, dashboardBrand: true } as Business).dashboardBrand;
    expect(on("business")).toBe(true);
    expect(on("starter")).toBe(false);
    expect(on("free")).toBe(false);
    expect(on("free", new Date(Date.now() + 86_400_000))).toBe(false);
  });

  it("uses the colour in light and dark", () => {
    const css = dashboardColours("#0E7490")!;
    expect(css).toContain("html:root{--color-brand:#0E7490;");
    expect(css).toContain("html:root.dark{--color-brand:color-mix(in srgb, #0E7490 55%, white)");
  });

  it("lets nothing but a colour into the page", () => {
    for (const bad of [null, "", "red", "#fff", "#0E7490}</style><script>"]) expect(dashboardColours(bad)).toBeNull();
  });
});
