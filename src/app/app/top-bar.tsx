"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import {
  Bell,
  BookOpen,
  CalendarCheck,
  CalendarX2,
  CircleHelp,
  CreditCard,
  LifeBuoy,
  Map,
  MessageSquareReply,
  Moon,
  Repeat,
  Sun,
  Vote,
  type LucideIcon,
  Sparkles,
} from "lucide-react";
import { Menu, menuItemClass } from "@/components/menu";
import { applyTheme } from "@/lib/theme";
import { setBadge } from "./phone/notifications";
import { markNotificationsRead, restartTour } from "./shell-actions";

export interface NoticeItem {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  at: string;
  unread: boolean;
}

const ICON: Record<string, LucideIcon> = {
  "booking.booked": CalendarCheck,
  "booking.requested": CalendarCheck,
  "booking.cancelled": CalendarX2,
  "booking.rescheduled": Repeat,
  "booking.paid": CreditCard,
  "poll.vote": Vote,
  "support.reply": MessageSquareReply,
  announcement: Sparkles,
  "billing.trial_ending": Sparkles,
  "billing.trial_ended": Sparkles,
};

function ago(iso: string, now: number) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

/**
 * The bell: newest first; opening it marks everything as seen. Checks for new ones when the tab regains focus.
 * `elsewhere`: unread ones in the owner's other brands.
 */
export function NotificationBell({ items, unread, elsewhere }: { items: NoticeItem[]; unread: number; elsewhere: number }) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(false);
  const [, start] = useTransition();
  const [now, setNow] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const count = seen ? 0 : unread;

  useEffect(() => {
    const onFocus = () => router.refresh();
    window.addEventListener("focus", onFocus);
    const timer = window.setInterval(() => router.refresh(), 120_000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(timer);
    };
  }, [router]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      setNow(Date.now());
      if (unread > 0 && !seen) {
        setSeen(true);
        setBadge(elsewhere);
        start(async () => {
          await markNotificationsRead();
        });
      }
    } else if (seen) {
      setSeen(false);
      router.refresh();
    }
  };

  return (
    <div ref={root} className="relative" data-tour="notifications">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={count ? `Notifications, ${count} new` : "Notifications"}
        className="relative inline-flex size-10 items-center justify-center rounded-full text-muted hover:bg-canvas hover:text-ink"
      >
        <Bell size={19} />
        {count ? (
          <span className="absolute right-1 top-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-alert px-1 text-[11px] font-bold leading-[18px] text-white">
            {count > 9 ? "9+" : count}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="absolute right-0 top-full z-50 mt-2 w-[min(360px,calc(100vw-24px))] animate-pop rounded-[14px] border border-line bg-surface shadow-[0_18px_50px_rgb(14_15_23/0.16)]">
          <p className="border-b border-line px-4 py-3 font-bold text-ink">Notifications</p>
          {items.length ? (
            <ul className="max-h-[420px] divide-y divide-line overflow-y-auto" aria-label="Notifications">
              {items.map((n) => {
                const Icon = ICON[n.kind] ?? Bell;
                const inner = (
                  <>
                    <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-tint text-brand">
                      <Icon size={16} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-semibold text-ink">{n.title}</span>
                      {n.body ? <span className="block truncate text-[13px] text-muted">{n.body}</span> : null}
                      <span className="mt-0.5 block text-xs text-muted">{ago(n.at, now)}</span>
                    </span>
                    {n.unread ? <span className="mt-2 size-2 shrink-0 rounded-full bg-brand" aria-label="New" /> : null}
                  </>
                );
                return (
                  <li key={n.id}>
                    {n.href ? (
                      <Link href={n.href} onClick={() => setOpen(false)} className="flex gap-3 px-4 py-3 hover:bg-canvas">
                        {inner}
                      </Link>
                    ) : (
                      <div className="flex gap-3 px-4 py-3">{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-4 py-8 text-center text-sm text-muted">
              Nothing yet. New bookings, cancellations and replies from our team show up here.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

const subscribe = (cb: () => void) => {
  const obs = new MutationObserver(cb);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => obs.disconnect();
};

/** One tap between light and dark (System stays available in the account menu). */
export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, () => document.documentElement.classList.contains("dark"), () => false);
  return (
    <button
      type="button"
      onClick={() => applyTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      data-tour="theme"
      className="inline-flex size-10 items-center justify-center rounded-full text-muted hover:bg-canvas hover:text-ink"
    >
      {dark ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  );
}

/** Help: support requests, the tour again, and the guides. */
export function HelpMenu() {
  const router = useRouter();
  return (
    <div data-tour="help">
      <Menu
        label="Help"
        align="right"
        panelClassName="w-64"
        triggerClassName="inline-flex size-10 items-center justify-center rounded-full text-muted hover:bg-canvas hover:text-ink"
        trigger={<CircleHelp size={19} />}
      >
        {(close) => (
          <>
            <Link href="/app/support" role="menuitem" className={menuItemClass}>
              <LifeBuoy size={16} className="text-muted" /> Help &amp; support
            </Link>
            <button
              type="button"
              role="menuitem"
              className={menuItemClass}
              onClick={async () => {
                close();
                await restartTour();
                router.push("/app?tour=1");
                router.refresh();
              }}
            >
              <Map size={16} className="text-muted" /> Take the tour
            </button>
            <Link href="/help" target="_blank" role="menuitem" className={menuItemClass}>
              <BookOpen size={16} className="text-muted" /> Help centre
            </Link>
          </>
        )}
      </Menu>
    </div>
  );
}
