"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BellRing, CalendarDays, LayoutList, Settings, Sparkles, Users } from "lucide-react";

const items = [
  { href: "/app", label: "Today", icon: CalendarDays, exact: true },
  { href: "/app/bookings", label: "Bookings", icon: LayoutList },
  { href: "/app/reminders", label: "Reminders", icon: BellRing },
  { href: "/app/services", label: "Services", icon: Sparkles },
  { href: "/app/clients", label: "Clients", icon: Users },
  { href: "/app/settings", label: "Settings", icon: Settings },
];

export function OwnerNav({ variant }: { variant: "rail" | "bar" }) {
  return <OwnerNavView variant={variant} pathname={usePathname()} />;
}

/** Renders the nav for a given path; with no path, nothing is highlighted (prerender fallback). */
export function OwnerNavView({ variant, pathname = "" }: { variant: "rail" | "bar"; pathname?: string }) {
  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  if (variant === "bar") {
    return (
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <ul className="grid grid-cols-6">
          {items.map(({ href, label, icon: Icon, exact }) => {
            const active = isActive(href, exact);
            return (
              <li key={href}>
                <Link
                  href={href}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                    active ? "text-brand" : "text-muted"
                  }`}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon size={20} strokeWidth={active ? 2.5 : 2} />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav className="space-y-1">
      {items.map(({ href, label, icon: Icon, exact }) => {
        const active = isActive(href, exact);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-full px-4 py-2.5 text-[15px] font-semibold transition-colors ${
              active ? "bg-tint text-brand" : "text-ink hover:bg-tint/60"
            }`}
          >
            <Icon size={19} strokeWidth={active ? 2.5 : 2} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
