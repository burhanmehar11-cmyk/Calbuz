"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Megaphone,
  BarChart3,
  CalendarDays,
  CreditCard,
  Layers,
  LifeBuoy,
  Network,
  LayoutGrid,
  MonitorCheck,
  Settings,
  Users,
  type LucideIcon,
  Ticket,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  /** Red count beside the label (e.g. support requests waiting for a reply). */
  badge?: number;
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

const ICONS: Record<string, LucideIcon> = {
  overview: LayoutGrid,
  customers: Users,
  bookings: CalendarDays,
  queue: Ticket,
  support: LifeBuoy,
  plans: Layers,
  networks: Network,
  billing: CreditCard,
  activity: Activity,
  health: MonitorCheck,
  reports: BarChart3,
  settings: Settings,
  announcements: Megaphone,
};

export function AdminNav({ groups, onNavigate }: { groups: NavGroup[]; onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="space-y-5">
      {groups.map((g) => (
        <div key={g.label}>
          <p className="mb-1.5 px-3 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{g.label}</p>
          <ul className="space-y-0.5">
            {g.items.map((item) => {
              const Icon = ICONS[item.icon] ?? LayoutGrid;
              const active = item.href === "/admin" ? path === "/admin" : path.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-[12px] px-3 py-2 text-[15px] font-bold transition-colors ${
                      active ? "bg-tint text-brand" : "text-muted hover:bg-canvas hover:text-ink"
                    }`}
                  >
                    <Icon size={18} aria-hidden />
                    {item.label}
                    {item.badge ? (
                      <span
                        className="ml-auto inline-flex min-w-[22px] items-center justify-center rounded-full bg-alert px-1.5 text-[12px] font-bold leading-[22px] text-white"
                        aria-label={`${item.badge} waiting`}
                      >
                        {item.badge > 99 ? "99+" : item.badge}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** Phone and tablet: the same navigation in a disclosure under the header. */
export function MobileNav({ groups }: { groups: NavGroup[] }) {
  return (
    <details className="group lg:hidden">
      <summary className="btn-secondary btn-sm cursor-pointer list-none">
        Menu
        {groups.some((g) => g.items.some((i) => i.badge)) ? <span className="size-2 rounded-full bg-alert" aria-label="Something is waiting" /> : null}
      </summary>
      <div className="absolute inset-x-0 top-full z-40 max-h-[75vh] overflow-y-auto border-b border-line bg-surface p-4 shadow-lg">
        <AdminNav groups={groups} />
      </div>
    </details>
  );
}
