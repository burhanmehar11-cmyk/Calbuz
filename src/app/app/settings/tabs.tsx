"use client";

import { usePathname } from "next/navigation";
import { Tabs } from "@/components/tabs";

const tabs = [
  { href: "/app/settings", label: "Business" },
  { href: "/app/settings/hours", label: "Availability" },
  { href: "/app/settings/phone", label: "Phone app" },
  { href: "/app/settings/messages", label: "Messages" },
  { href: "/app/settings/email", label: "Email sender" },
  { href: "/app/settings/copies", label: "Email copies" },
  { href: "/app/settings/share", label: "Share & embed" },
  { href: "/app/settings/booking-page", label: "Booking page" },
  { href: "/app/settings/assistant", label: "AI assistant" },
  { href: "/app/settings/white-label", label: "White label" },
  { href: "/app/settings/tools", label: "Tracking & tools" },
  { href: "/app/settings/brands", label: "Brands" },
  { href: "/app/settings/billing", label: "Plan & billing" },
];

/** `ai`: the AI features are set up, so their tab has something to show. */
export function SettingsTabs({ ai }: { ai: boolean }) {
  return <SettingsTabsView pathname={usePathname()} ai={ai} />;
}

export function SettingsTabsView({ pathname = "", ai }: { pathname?: string; ai: boolean }) {
  const shown = tabs.filter((t) => ai || t.href !== "/app/settings/assistant");
  return <Tabs label="Settings" tabs={shown.map((t) => ({ ...t, active: pathname === t.href }))} />;
}
