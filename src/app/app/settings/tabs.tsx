"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Tabs } from "@/components/tabs";

const tabs = [
  { href: "/app/settings", label: "Business" },
  { href: "/app/settings/hours", label: "Availability" },
  { href: "/app/settings/phone", label: "Phone app" },
  { href: "/app/settings/messages", label: "Messages" },
  { href: "/app/settings/email", label: "Email sender" },
  { href: "/app/settings/copies", label: "Email copies" },
  { href: "/app/settings/invoices", label: "Tax & invoices" },
  { href: "/app/settings/share", label: "Share & embed" },
  { href: "/app/settings/booking-page", label: "Booking page" },
  { href: "/app/settings/languages", label: "Languages" },
  { href: "/app/settings/assistant", label: "AI assistant" },
  { href: "/app/settings/white-label", label: "White label" },
  { href: "/app/settings/tools", label: "Tracking & tools" },
  { href: "/app/settings/brands", label: "Brands" },
  { href: "/app/settings/billing", label: "Plan & billing" },
];

/** `ai`: the AI features are set up, so their tab has something to show. */
export function SettingsTabs({ ai }: { ai: boolean }) {
  const pathname = usePathname();
  const row = useRef<HTMLDivElement>(null);
  // On a phone the open tab can be far to the right of what fits.
  useEffect(() => {
    const open = row.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (open?.parentElement) open.parentElement.scrollLeft = open.offsetLeft - open.parentElement.offsetLeft - 24;
  }, [pathname]);
  return <div ref={row}><SettingsTabsView pathname={pathname} ai={ai} /></div>;
}

export function SettingsTabsView({ pathname = "", ai }: { pathname?: string; ai: boolean }) {
  const shown = tabs.filter((t) => ai || t.href !== "/app/settings/assistant");
  return <Tabs label="Settings" tabs={shown.map((t) => ({ ...t, active: pathname === t.href }))} />;
}
