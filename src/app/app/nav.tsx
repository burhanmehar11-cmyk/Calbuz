"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BadgeCheck,
  BarChart3,
  BellRing,
  Blocks,
  Bot,
  CalendarCheck,
  CalendarDays,
  Clock,
  DoorOpen,
  FileText,
  Gift,
  Home,
  Hourglass,
  LifeBuoy,
  Link2,
  Route,
  LockKeyhole,
  MoreHorizontal,
  Settings,
  Star,
  Ticket,
  Users,
  UsersRound,
  Percent,
  Vote,
  X,
  type LucideIcon,
} from "lucide-react";

type Item = { href: string; label: string; icon: LucideIcon; match?: (p: string) => boolean; /** Needs Pro. */ pro?: true };

const startsWith = (href: string) => (p: string) => p === href || p.startsWith(`${href}/`);

export const NAV: { group?: string; items: Item[] }[] = [
  {
    items: [
      { href: "/app", label: "Today", icon: Home, match: (p) => p === "/app" },
      { href: "/app/services", label: "Scheduling", icon: Link2 },
      { href: "/app/bookings", label: "Bookings", icon: CalendarCheck },
      { href: "/app/polls", label: "Meeting polls", icon: Vote },
      { href: "/app/routing", label: "Routing forms", icon: Route },
      { href: "/app/queue", label: "Clinic queue", icon: Ticket },
      { href: "/app/calendar", label: "Calendar", icon: CalendarDays },
      { href: "/app/settings/hours", label: "Availability", icon: Clock },
      { href: "/app/team", label: "Team", icon: UsersRound },
      { href: "/app/rooms", label: "Rooms", icon: DoorOpen },
    ],
  },
  {
    group: "Clients",
    items: [
      { href: "/app/clients", label: "Clients", icon: Users },
      { href: "/app/waitlist", label: "Waiting list", icon: Hourglass, pro: true },
      { href: "/app/reviews", label: "Reviews", icon: Star, pro: true },
      { href: "/app/members", label: "Members", icon: BadgeCheck, pro: true },
      { href: "/app/reminders", label: "Reminders", icon: BellRing },
    ],
  },
  {
    group: "Money",
    items: [
      { href: "/app/invoices", label: "Invoices", icon: FileText, pro: true },
      { href: "/app/gift-cards", label: "Gift cards", icon: Gift, pro: true },
      { href: "/app/commission", label: "Commission", icon: Percent },
    ],
  },
  {
    group: "Grow",
    items: [
      { href: "/app/analytics", label: "Analytics", icon: BarChart3, pro: true },
      { href: "/app/integrations", label: "Integrations", icon: Blocks },
      { href: "/app/automations", label: "Automations", icon: Bot },
    ],
  },
];

export const HELP_ITEM: Item = { href: "/app/support", label: "Help & support", icon: LifeBuoy };

export const SETTINGS_ITEM: Item = {
  href: "/app/settings",
  label: "Settings",
  icon: Settings,
  match: (p) => startsWith("/app/settings")(p) && !p.startsWith("/app/settings/hours"),
};

const isActive = (item: Item, pathname: string) => (item.match ?? startsWith(item.href))(pathname);

/** The clinic queue page is listed only for businesses that turned it on. */
const visible = (item: Item, clinicQueue: boolean) => clinicQueue || item.href !== "/app/queue";

export function SidebarNav({ clinicQueue = false, pro = true }: { clinicQueue?: boolean; pro?: boolean }) {
  const pathname = usePathname();
  const nav = useRef<HTMLDivElement>(null);
  // The list can be taller than the screen: keep the page you're on in sight.
  useEffect(() => {
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [pathname]);
  return <div ref={nav}><SidebarNavView pathname={pathname} clinicQueue={clinicQueue} pro={pro} /></div>;
}

/** With no path nothing is highlighted (used as the prerender fallback). */
export function SidebarNavView({ pathname = "", clinicQueue = false, pro = true }: { pathname?: string; clinicQueue?: boolean; pro?: boolean }) {
  return (
    <nav aria-label="Main" className="space-y-5">
      {NAV.map((section, i) => (
        <div key={section.group ?? i}>
          {section.group ? (
            <p className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-[0.08em] text-muted/80">{section.group}</p>
          ) : null}
          <ul className="space-y-0.5">
            {section.items.filter((item) => visible(item, clinicQueue)).map((item) => (
              <li key={item.href}>
                <SideLink item={item} active={isActive(item, pathname)} locked={!pro && item.pro} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function SettingsLink() {
  const pathname = usePathname();
  return (
    <div className="space-y-0.5">
      <SideLink item={HELP_ITEM} active={isActive(HELP_ITEM, pathname)} />
      <SideLink item={SETTINGS_ITEM} active={isActive(SETTINGS_ITEM, pathname)} />
    </div>
  );
}

export function SettingsLinkView() {
  return (
    <div className="space-y-0.5">
      <SideLink item={HELP_ITEM} active={false} />
      <SideLink item={SETTINGS_ITEM} active={false} />
    </div>
  );
}

function SideLink({ item, active, locked }: { item: Item; active: boolean; locked?: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      data-tour={`nav:${item.href}`}
      aria-current={active ? "page" : undefined}
      className={`group relative flex items-center gap-3 scroll-my-6 rounded-[10px] px-3 py-1.5 text-[15px] font-semibold transition-colors ${
        active ? "bg-tint text-brand" : "text-ink/85 hover:bg-canvas hover:text-ink"
      }`}
    >
      {active ? <span className="absolute -left-4 top-1.5 bottom-1.5 w-1 rounded-r-full bg-brand" /> : null}
      <Icon size={19} strokeWidth={active ? 2.4 : 2} className={active ? "" : "text-muted group-hover:text-ink"} />
      {item.label}
      {locked && <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted"><LockKeyhole size={13} /> Pro</span>}
    </Link>
  );
}

/* ---------- Phone: bottom bar with a "More" sheet ---------- */

const BAR = ["/app", "/app/bookings", "/app/calendar", "/app/services"];

export function MobileBar({ clinicQueue = false, pro = true }: { clinicQueue?: boolean; pro?: boolean }) {
  return <MobileBarView pathname={usePathname()} clinicQueue={clinicQueue} pro={pro} />;
}

export function MobileBarView({ pathname = "", clinicQueue = false, pro = true }: { pathname?: string; clinicQueue?: boolean; pro?: boolean }) {
  const [more, setMore] = useState(false);
  const all = [...NAV.flatMap((s) => s.items), HELP_ITEM, SETTINGS_ITEM].filter((item) => visible(item, clinicQueue));
  const bar = BAR.map((h) => all.find((i) => i.href === h)!);
  const rest = all.filter((i) => !BAR.includes(i.href));
  const moreActive = rest.some((i) => isActive(i, pathname));

  // Close the sheet after navigating.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- route changed, hide the sheet
    setMore(false);
  }, [pathname]);

  return (
    <>
      {more ? (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="More pages">
          <button type="button" aria-label="Close" className="absolute inset-0 bg-night/60" onClick={() => setMore(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[90dvh] animate-fade-up overflow-y-auto rounded-t-[24px] bg-surface p-4 pb-[calc(5rem+env(safe-area-inset-bottom))]">
            <div className="mb-3 flex items-center justify-between px-1">
              <p className="font-bold">More</p>
              <button type="button" onClick={() => setMore(false)} className="btn-ghost btn-sm" aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <ul className="grid grid-cols-3 gap-2">
              {rest.map((item) => {
                const Icon = item.icon;
                const active = isActive(item, pathname);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={`flex flex-col items-center gap-1.5 rounded-[14px] border px-2 py-3 text-xs font-bold ${
                        active ? "border-brand bg-tint text-brand" : "border-line text-ink"
                      }`}
                    >
                      <Icon size={20} />
                      {item.label}{!pro && item.pro && " · Pro"}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      ) : null}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <ul className="grid grid-cols-5">
          {bar.map((item) => {
            const Icon = item.icon;
            const active = isActive(item, pathname);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                    active ? "text-brand" : "text-muted"
                  }`}
                >
                  <Icon size={20} strokeWidth={active ? 2.5 : 2} />
                  {item.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setMore((m) => !m)}
              aria-expanded={more}
              className={`flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                more || moreActive ? "text-brand" : "text-muted"
              }`}
            >
              <MoreHorizontal size={20} />
              More
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
