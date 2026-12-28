"use client";

import Link from "next/link";
import {
  CalendarOff,
  Check,
  ChevronDown,
  Code2,
  ExternalLink,
  Layers,
  Link2,
  LogOut,
  MessageSquareText,
  Plus,
  Smartphone,
  Sparkles,
  Store,
  UserPlus,
  UserRound,
} from "lucide-react";
import { Menu, menuItemClass } from "@/components/menu";
import { ThemeSwitch } from "@/components/theme-switch";
import { BusinessAvatar } from "@/components/business-header";
import { logout } from "../(auth)/actions";
import { switchBrand } from "./settings/brands/actions";

const CREATE = [
  { href: "/app/services/new", icon: Sparkles, title: "Service", body: "Something clients can book online" },
  { href: "/app/services?tab=links", icon: Link2, title: "One-time link", body: "A private link that works for one booking" },
  { href: "/app/bookings/new", icon: Store, title: "Booking", body: "A walk-in or a phone booking" },
  { href: "/app/settings/hours", icon: CalendarOff, title: "Time off", body: "Close a day or change its hours" },
];

export function CreateMenu({ compact = false, team }: { compact?: boolean; team: boolean }) {
  return (
    <Menu
      label="Create"
      triggerClassName={
        compact
          ? "inline-flex size-10 items-center justify-center rounded-full bg-brand text-on-brand"
          : "flex w-full items-center justify-center gap-2 rounded-full border-2 border-brand bg-surface px-4 py-2 text-[15px] font-bold text-brand transition-colors hover:bg-tint"
      }
      trigger={
        compact ? (
          <Plus size={20} />
        ) : (
          <>
            <Plus size={18} strokeWidth={2.6} /> Create
          </>
        )
      }
      align={compact ? "right" : "left"}
      panelClassName="w-[300px]"
    >
      <p className="px-3 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">Create new</p>
      {CREATE.map((c) => (
        <Link key={c.title} href={c.href} role="menuitem" className="flex gap-3 rounded-[10px] px-3 py-2.5 hover:bg-tint">
          <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-tint text-brand">
            <c.icon size={16} />
          </span>
          <span>
            <span className="block text-[14px] font-bold text-ink">{c.title}{!team && c.href === "/app/bookings/new" ? " · Team" : ""}</span>
            <span className="block text-xs text-muted">{c.body}</span>
          </span>
        </Link>
      ))}
    </Menu>
  );
}

export function AccountMenu({
  userName,
  userEmail,
  businessName,
  logoId,
  bookingUrl,
  bookingPath,
  brands = [],
}: {
  brands?: { id: string; name: string; logoId: string | null; current: boolean }[];
  userName: string;
  userEmail: string;
  businessName: string;
  logoId: string | null;
  bookingUrl: string;
  bookingPath: string;
}) {
  return (
    <Menu
      label="Account"
      align="right"
      panelClassName="w-72"
      triggerClassName="flex items-center gap-1.5 rounded-full p-0.5 pr-1.5 hover:bg-canvas"
      trigger={
        <>
          <BusinessAvatar name={logoId ? businessName : userName} logoId={logoId} size={36} />
          <ChevronDown size={16} className="text-muted" />
        </>
      }
    >
      <div className="border-b border-line px-3 pb-3 pt-2">
        <p className="truncate font-bold text-ink">{userName}</p>
        <p className="truncate text-xs text-muted">{userEmail}</p>
        <p className="mt-2 truncate text-xs font-semibold text-ink">{businessName}</p>
        <a href={bookingPath} target="_blank" className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-brand">
          {bookingUrl.replace(/^https?:\/\//, "")} <ExternalLink size={11} />
        </a>
      </div>
      {brands.length ? (
        <div className="border-b border-line py-1" data-testid="brand-switcher">
          <p className="px-3 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">Brands</p>
          {brands.map((b) => (
            <form key={b.id} action={switchBrand}>
              <input type="hidden" name="id" value={b.id} />
              <button type="submit" role="menuitem" className={menuItemClass} aria-current={b.current || undefined}>
                <BusinessAvatar name={b.name} logoId={b.logoId} size={22} />
                <span className="min-w-0 flex-1 truncate text-left">{b.name}</span>
                {b.current ? <Check size={15} className="text-brand" /> : null}
              </button>
            </form>
          ))}
          <Link href="/app/settings/brands" role="menuitem" className={`${menuItemClass} text-muted`}>
            <Layers size={16} /> Manage brands
          </Link>
        </div>
      ) : null}
      <div className="py-1">
        <p className="px-3 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">Account settings</p>
        <Link href="/app/settings" role="menuitem" className={menuItemClass}>
          <UserRound size={16} className="text-muted" /> Business profile
        </Link>
        <Link href="/app/settings/messages" role="menuitem" className={menuItemClass}>
          <MessageSquareText size={16} className="text-muted" /> Messages
        </Link>
        <Link href="/app/settings/share" role="menuitem" className={menuItemClass}>
          <Code2 size={16} className="text-muted" /> Share &amp; embed
        </Link>
        <Link href="/app/settings/phone" role="menuitem" className={menuItemClass}>
          <Smartphone size={16} className="text-muted" /> Phone app
        </Link>
        <Link href="/#pricing" role="menuitem" className={menuItemClass}>
          <UserPlus size={16} className="text-muted" /> Plans
        </Link>
      </div>
      <div className="border-t border-line px-2 py-2.5">
        <p className="px-1 pb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">Appearance</p>
        <ThemeSwitch />
      </div>
      <form action={logout} className="border-t border-line pt-1">
        <button type="submit" role="menuitem" className={`${menuItemClass} text-muted`}>
          <LogOut size={16} /> Log out
        </button>
      </form>
    </Menu>
  );
}
