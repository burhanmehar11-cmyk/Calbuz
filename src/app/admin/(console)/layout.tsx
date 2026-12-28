import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { LogOut, Search } from "lucide-react";
import { logout } from "@/app/(auth)/actions";
import { CalbuzExtras } from "@/components/calbuz-extras";
import { Logo } from "@/components/logo";
import { RefreshOnFocus } from "@/components/refresh-on-focus";
import { ThemeSwitch } from "@/components/theme-switch";
import { initials } from "@/lib/initials";
import { ROLE_LABELS, roleCan, type Permission } from "@/lib/staff-roles";
import { currentEnvironment } from "@/server/activity";
import { requireStaff } from "@/server/staff";
import { openTicketCount } from "@/server/support";
import { AdminNav, MobileNav, type NavGroup } from "./nav";
import { adminSearch } from "./search-action";

export const metadata: Metadata = {
  title: { default: "Admin · CalBuz", template: "%s · CalBuz admin" },
  robots: { index: false, follow: false },
};

const NAV: { label: string; items: { href: string; label: string; icon: string; permission: Permission }[] }[] = [
  {
    label: "Operations",
    items: [
      { href: "/admin", label: "Overview", icon: "overview", permission: "overview.view" },
      { href: "/admin/customers", label: "Customers", icon: "customers", permission: "customers.view" },
      { href: "/admin/bookings", label: "Bookings", icon: "bookings", permission: "bookings.view" },
      { href: "/admin/queue", label: "Clinic queue", icon: "queue", permission: "bookings.view" },
      { href: "/admin/support", label: "Support", icon: "support", permission: "support.reply" },
    ],
  },
  {
    label: "Revenue",
    items: [
      { href: "/admin/plans", label: "Plans & access", icon: "plans", permission: "plans.edit" },
      { href: "/admin/billing", label: "Billing", icon: "billing", permission: "billing.view" },
    ],
  },
  {
    label: "Management",
    items: [
      { href: "/admin/activity", label: "Activity", icon: "activity", permission: "activity.view" },
      { href: "/admin/networks", label: "Shared IPs", icon: "networks", permission: "networks.view" },
      { href: "/admin/health", label: "System health", icon: "health", permission: "health.view" },
      { href: "/admin/announcements", label: "Announcements", icon: "announcements", permission: "settings.manage" },
      { href: "/admin/reports", label: "Reports", icon: "reports", permission: "overview.view" },
      { href: "/admin/settings", label: "Settings", icon: "settings", permission: "settings.manage" },
    ],
  },
];

async function navFor(): Promise<{ groups: NavGroup[]; name: string; role: string }> {
  const ctx = await requireStaff("overview.view", "admin.layout");
  const waiting = roleCan(ctx.staff.role, "support.reply") ? await openTicketCount() : 0;
  const groups = NAV.map((g) => ({
    label: g.label,
    items: g.items
      .filter((i) => roleCan(ctx.staff.role, i.permission))
      .map(({ href, label, icon }) => ({ href, label, icon, badge: href === "/admin/support" ? waiting : undefined })),
  })).filter((g) => g.items.length > 0);
  return { groups, name: ctx.user.name, role: ROLE_LABELS[ctx.staff.role] };
}

async function Sidebar() {
  const { groups, name, role } = await navFor();
  return (
    <>
      <RefreshOnFocus />
      <div className="-mx-4 flex-1 overflow-y-auto px-4">
        <AdminNav groups={groups} />
      </div>
      <div className="flex items-center gap-3 border-t border-line pt-4">
        <span className="flex size-10 items-center justify-center rounded-full bg-tint text-sm font-bold text-brand">{initials(name)}</span>
        <div className="min-w-0">
          <p className="truncate font-bold">{name}</p>
          <p className="text-[13px] text-muted">{role}</p>
        </div>
      </div>
    </>
  );
}

async function MobileMenu() {
  const { groups } = await navFor();
  return <MobileNav groups={groups} />;
}

function EnvBadge() {
  const env = currentEnvironment();
  const live = env === "production";
  return (
    <span
      className={`hidden items-center gap-1.5 rounded-[8px] px-2 py-1 font-mono text-[11px] uppercase tracking-[0.1em] sm:inline-flex ${
        live ? "bg-alert/10 text-alert" : "bg-tint text-brand"
      }`}
      title={live ? "Live customer data" : "Not production"}
    >
      <span className={`size-1.5 rounded-full ${live ? "bg-alert" : "bg-brand"}`} aria-hidden />
      Staff · {env}
    </span>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-canvas lg:flex" data-clarity-mask="True">
      <CalbuzExtras details />
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col gap-4 border-r border-line bg-surface px-4 pb-4 pt-5 lg:flex">
        <Link href="/admin" className="px-2" aria-label="CalBuz admin home">
          <Logo size={30} />
        </Link>
        <Suspense fallback={<div className="flex-1" />}>
          <Sidebar />
        </Suspense>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur md:px-8">
          <Link href="/admin" className="lg:hidden" aria-label="CalBuz admin home">
            <Logo size={22} />
          </Link>
          <form action={adminSearch} role="search" className="relative hidden max-w-md flex-1 md:block">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
            <label htmlFor="admin-q" className="sr-only">
              Search customers, bookings or traces
            </label>
            <input
              id="admin-q"
              name="q"
              className="field h-10 pl-9 text-[14px]"
              placeholder="Workspace, link, user, booking or trace ID"
              autoComplete="off"
            />
          </form>
          <div className="ml-auto flex items-center gap-2">
            <EnvBadge />
            <ThemeSwitch compact />
            <Link href="/app" className="btn-secondary btn-sm hidden sm:inline-flex">
              Customer app
            </Link>
            <form action={logout}>
              <button className="btn-secondary btn-sm" aria-label="Log out" title="Log out">
                <LogOut size={15} aria-hidden />
              </button>
            </form>
            <Suspense fallback={null}>
              <MobileMenu />
            </Suspense>
          </div>
        </header>
        <main className="relative px-4 pb-16 pt-6 md:px-8 md:pt-8">
          <div className="mx-auto max-w-[1180px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
