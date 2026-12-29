import type { Metadata } from "next";

/**
 * Team: the business's own logo, name and colour in place of CalBuz's in its dashboard and staff schedules.
 * Emails to the owner, billing and support stay CalBuz's: they come from us.
 */

/** The browser tab. The home screen icon stays the phone app's. Nothing to change = CalBuz's own, from the root layout. */
export function dashboardTab(name: string, icon: string): Metadata {
  return {
    title: { template: `%s · ${name}`, default: name },
    icons: { icon: { url: icon, type: "image/png", sizes: "192x192" }, apple: "/apple-icon.png" },
  };
}

/** The colour in light and dark, like the booking page's (skinProps in booking-design.ts). On paper it stays CalBuz's plain one. */
export function dashboardColours(accent: string | null): string | null {
  // It goes into a style tag as it is.
  if (!accent || !/^#[0-9a-f]{6}$/i.test(accent)) return null;
  const mix = (amount: number, other: string) => `color-mix(in srgb, ${accent} ${amount}%, ${other})`;
  const rule = (vars: Record<string, string>) => Object.entries(vars).map(([k, v]) => `--color-${k}:${v}`).join(";");
  const light = rule({ brand: accent, "brand-dark": mix(85, "black"), "on-brand": "#ffffff", tint: mix(10, "white"), chart: accent });
  const dark = rule({ brand: mix(55, "white"), "brand-dark": mix(40, "white"), "on-brand": "#0e0f17", tint: mix(35, "#1a1b29"), chart: mix(70, "white") });
  return `@media screen{html:root{${light}}html:root.dark{${dark}}}`;
}
