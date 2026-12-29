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
  ChevronDown,
  Clock,
  DoorOpen,
  FileText,
  Gift,
  HeartHandshake,
  Home,
  Hourglass,
  LifeBuoy,
  Link2,
  Receipt,
  Route,
  LockKeyhole,
  MoreHorizontal,
  Settings,
  SlidersHorizontal,
  Star,
  Ticket,
  Users,
  UsersRound,
  Percent,
  Vote,
  X,
  type LucideIcon,
} from "lucide-react";
import { navCookie, type NavGroup } from "@/lib/sidebar";

type Item = { href: string; label: string; icon: LucideIcon; match?: (p: string) => boolean; /** Needs Pro. */ pro?: true };

const startsWith = (href: string) => (p: string) => p === href || p.startsWith(`${href}/`);

type Group = { id: NavGroup; label: string; icon: LucideIcon; items: Item[] };

/** Always in sight. The first four are also the phone's bar. */
const DAILY: Item[] = [
  { href: "/app", label: "Today", icon: Home, match: (p) => p === "/app" },
  { href: "/app/bookings", label: "Bookings", icon: CalendarCheck },
  { href: "/app/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/app/services", label: "Scheduling", icon: Link2 },
  { href: "/app/settings/hours", label: "Availability", icon: Clock },
  { href: "/app/clients", label: "Clients", icon: Users },
  { href: "/app/team", label: "Team", icon: UsersRound },
];
const BAR = DAILY.slice(0, 4);

/** What not everyone uses, in categories that open and close. */
const GROUPS: Group[] = [
  {
    id: "tools", label: "Booking tools", icon: SlidersHorizontal,
    items: [
      { href: "/app/polls", label: "Meeting polls", icon: Vote },
      { href: "/app/routing", label: "Routing forms", icon: Route },
      { href: "/app/rooms", label: "Rooms", icon: DoorOpen },
      { href: "/app/queue", label: "Clinic queue", icon: Ticket },
    ],
  },
  {
    id: "care", label: "Client care", icon: HeartHandshake,
    items: [
      { href: "/app/waitlist", label: "Waiting list", icon: Hourglass, pro: true },
      { href: "/app/reviews", label: "Reviews", icon: Star, pro: true },
      { href: "/app/members", label: "Members", icon: BadgeCheck, pro: true },
      { href: "/app/reminders", label: "Reminders", icon: BellRing },
    ],
  },
  {
    id: "sales", label: "Sales", icon: Receipt,
    items: [
      { href: "/app/invoices", label: "Invoices", icon: FileText, pro: true },
      { href: "/app/gift-cards", label: "Gift cards", icon: Gift, pro: true },
      { href: "/app/commission", label: "Commission", icon: Percent },
    ],
  },
];

const GROW: Item[] = [
  { href: "/app/analytics", label: "Analytics", icon: BarChart3, pro: true },
  { href: "/app/integrations", label: "Integrations", icon: Blocks },
  { href: "/app/automations", label: "Automations", icon: Bot },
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

export function SidebarNav({ clinicQueue = false, pro = true, open }: { clinicQueue?: boolean; pro?: boolean; open: NavGroup[] }) {
  const pathname = usePathname();
  const nav = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(open);
  // The page you're on opens its category. Closing it lasts until you go to another page.
  const [shut, setShut] = useState("");
  // The list can be taller than the screen: keep the page you're on in sight.
  useEffect(() => {
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [pathname]);
  const isOpen = (g: Group) => left.includes(g.id) || (g.items.some((i) => isActive(i, pathname)) && shut !== `${g.id} ${pathname}`);
  const toggle = (g: Group) => {
    const close = isOpen(g);
    const next = close ? left.filter((id) => id !== g.id) : [...left, g.id];
    setLeft(next);
    setShut(close ? `${g.id} ${pathname}` : "");
    document.cookie = navCookie(next);
  };
  return <div ref={nav}><SidebarNavView pathname={pathname} clinicQueue={clinicQueue} pro={pro} isOpen={isOpen} toggle={toggle} /></div>;
}

/** With no path nothing is highlighted or open (used as the prerender fallback). */
export function SidebarNavView({ pathname = "", clinicQueue = false, pro = true, isOpen = () => false, toggle }: {
  pathname?: string;
  clinicQueue?: boolean;
  pro?: boolean;
  isOpen?: (g: Group) => boolean;
  toggle?: (g: Group) => void;
}) {
  const links = (items: Item[], inside = false) =>
    items.filter((item) => visible(item, clinicQueue)).map((item) => (
      <li key={item.href}>
        <SideLink item={item} active={isActive(item, pathname)} locked={!pro && item.pro} inside={inside} />
      </li>
    ));
  return (
    <nav aria-label="Main">
      <ul className="space-y-0.5">{links(DAILY)}</ul>
      <div className="mt-3 space-y-0.5 border-t border-line pt-3">
        {GROUPS.map((g) => {
          const open = isOpen(g);
          const here = !open && g.items.some((i) => isActive(i, pathname));
          return (
            <div key={g.id}>
              <button
                type="button"
                onClick={() => toggle?.(g)}
                aria-expanded={open}
                aria-controls={`nav-${g.id}`}
                // Closed, it stands in for its pages in the tour.
                data-tour={open ? undefined : g.items.map((i) => `nav:${i.href}`).join(" ")}
                className={`group flex w-full items-center gap-3 rounded-[10px] px-3 py-1.5 text-[15px] font-semibold transition-colors ${here ? "bg-tint text-brand" : "text-ink/85 hover:bg-canvas hover:text-ink"}`}
              >
                <g.icon size={19} aria-hidden className={here ? "" : "text-muted group-hover:text-ink"} />
                {g.label}
                <ChevronDown size={17} aria-hidden className={`ml-auto text-muted transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
              </button>
              <ul id={`nav-${g.id}`} hidden={!open} className="mb-2 ml-[21px] mt-0.5 space-y-0.5 border-l border-line pl-2">
                {links(g.items, true)}
              </ul>
            </div>
          );
        })}
      </div>
      <ul className="mt-3 space-y-0.5 border-t border-line pt-3">{links(GROW)}</ul>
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

/** `inside` a category there's a line in place of an icon. */
function SideLink({ item, active, locked, inside }: { item: Item; active: boolean; locked?: boolean; inside?: boolean }) {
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
      {active && !inside ? <span className="absolute -left-4 top-1.5 bottom-1.5 w-1 rounded-r-full bg-brand" /> : null}
      {inside ? null : <Icon size={19} strokeWidth={active ? 2.4 : 2} className={active ? "" : "text-muted group-hover:text-ink"} />}
      {item.label}
      {locked && <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted"><LockKeyhole size={13} /> Pro</span>}
    </Link>
  );
}

/* ---------- Phone: bottom bar with a "More" sheet ---------- */

export function MobileBar({ clinicQueue = false, pro = true }: { clinicQueue?: boolean; pro?: boolean }) {
  return <MobileBarView pathname={usePathname()} clinicQueue={clinicQueue} pro={pro} />;
}

export function MobileBarView({ pathname = "", clinicQueue = false, pro = true }: { pathname?: string; clinicQueue?: boolean; pro?: boolean }) {
  const [more, setMore] = useState(false);
  const sections = [{ id: "daily", label: "", items: DAILY.slice(BAR.length) }, ...GROUPS, { id: "rest", label: "Business", items: [...GROW, SETTINGS_ITEM, HELP_ITEM] }]
    .map((g) => ({ ...g, items: g.items.filter((item) => visible(item, clinicQueue)) }));
  const moreActive = sections.some((g) => g.items.some((i) => isActive(i, pathname)));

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
            <div className="space-y-4">
              {sections.map((g) => (
                <section key={g.id} aria-label={g.label || undefined}>
                  {g.label ? <h2 className="mb-2 px-1 text-sm font-bold text-muted">{g.label}</h2> : null}
                  <ul className="grid grid-cols-3 gap-2">
                  {g.items.map((item) => {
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
                </section>
              ))}
            </div>
          </div>
        </div>
      ) : null}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <ul className="grid grid-cols-5">
          {BAR.map((item) => {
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
