"use client";

import { usePathname } from "next/navigation";
import { Tabs } from "@/components/tabs";

const tabs = [
  { href: "/app/settings", label: "Business" },
  { href: "/app/settings/hours", label: "Availability" },
  { href: "/app/settings/messages", label: "Messages" },
  { href: "/app/settings/email", label: "Email sender" },
  { href: "/app/settings/share", label: "Share & embed" },
  { href: "/app/settings/booking-page", label: "Booking page" },
  { href: "/app/settings/white-label", label: "White label" },
  { href: "/app/settings/tools", label: "Tracking & tools" },
  { href: "/app/settings/brands", label: "Brands" },
  { href: "/app/settings/billing", label: "Plan & billing" },
];

export function SettingsTabs() {
  return <SettingsTabsView pathname={usePathname()} />;
}

export function SettingsTabsView({ pathname = "" }: { pathname?: string }) {
  return <Tabs label="Settings" tabs={tabs.map((t) => ({ ...t, active: pathname === t.href }))} />;
}
