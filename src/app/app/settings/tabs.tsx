"use client";

import { usePathname } from "next/navigation";
import { Tabs } from "@/components/tabs";

const tabs = [
  { href: "/app/settings", label: "Business" },
  { href: "/app/settings/hours", label: "Availability" },
  { href: "/app/settings/team", label: "Team" },
  { href: "/app/settings/messages", label: "Messages" },
  { href: "/app/settings/share", label: "Share & embed" },
  { href: "/app/settings/tools", label: "Branding & tools" },
  { href: "/app/settings/billing", label: "Plan & billing" },
];

export function SettingsTabs() {
  return <SettingsTabsView pathname={usePathname()} />;
}

export function SettingsTabsView({ pathname = "" }: { pathname?: string }) {
  return <Tabs label="Settings" tabs={tabs.map((t) => ({ ...t, active: pathname === t.href }))} />;
}
