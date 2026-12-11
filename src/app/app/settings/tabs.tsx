"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { href: "/app/settings", label: "Business" },
  { href: "/app/settings/hours", label: "Hours & holidays" },
  { href: "/app/settings/team", label: "Team" },
  { href: "/app/settings/messages", label: "Messages" },
  { href: "/app/settings/share", label: "Share & embed" },
];

export function SettingsTabs() {
  return <SettingsTabsView pathname={usePathname()} />;
}

export function SettingsTabsView({ pathname = "" }: { pathname?: string }) {
  return (
    <div className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4">
      {tabs.map((t) => {
        const active = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`btn-sm btn shrink-0 ${active ? "bg-ink text-white" : "border border-line bg-white text-ink"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
