import { hasPro, hasTeam, onTrial } from "@/lib/access";
import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { ExternalLink, Sparkles } from "lucide-react";
import { CalbuzExtras } from "@/components/calbuz-extras";
import { OwnColours, OwnLogo } from "@/components/dashboard-brand";
import { Logo } from "@/components/logo";
import { sha256 } from "@/lib/password";
import { NAV_COOKIE, openGroups } from "@/lib/sidebar";
import { getCurrentSession, openedBusiness, requireBusiness } from "@/server/auth";
import { dashboardMetadata } from "@/server/client-metadata";
import { bookingPageUrl } from "@/server/messages";
import { PLAN_NAME } from "@/server/billing/paddle";
import { MobileBar, MobileBarView, SettingsLink, SettingsLinkView, SidebarNav, SidebarNavView } from "./nav";
import { AccountMenu, CreateMenu } from "./shell-menus";
import { HelpMenu, NotificationBell, ThemeToggle } from "./top-bar";
import { DashboardTour } from "./tour";
import { KeepUp } from "./phone/keep-up";
import { listNotifications } from "@/server/notifications";
import { listBrands } from "@/server/brands";
import { unreadByBrand } from "@/server/push";

export async function generateMetadata(): Promise<Metadata> {
  const signedIn = await getCurrentSession();
  return dashboardMetadata(signedIn && (await openedBusiness(signedIn.user.id)));
}

/** CalBuz's logo, or on Team the business's own. */
async function DashboardLogo({ size }: { size?: number }) {
  const { business } = await requireBusiness();
  return business.dashboardBrand ? <OwnLogo business={business} size={size} /> : <Logo size={size} />;
}

async function Colours() {
  return <OwnColours business={(await requireBusiness()).business} />;
}

async function TopBarRight({ compact = false }: { compact?: boolean }) {
  const { user, business } = await requireBusiness();
  const path = `/${business.slug}`;
  const [items, unread, brands] = await Promise.all([listNotifications(business.id), unreadByBrand(user.id), listBrands(user.id)]);
  const here = unread.find((u) => u.id === business.id)?.unread ?? 0;
  return (
    <div className="flex items-center gap-1 sm:gap-2">
      {compact ? (
        <CreateMenu compact team={hasTeam(business)} />
      ) : (
        <Link href={path} target="_blank" data-tour="booking-page" className="btn-secondary btn-sm mr-2 hidden lg:inline-flex">
          <ExternalLink size={15} /> View booking page
        </Link>
      )}
      {compact ? null : <ThemeToggle />}
      <HelpMenu />
      <NotificationBell
        unread={here}
        elsewhere={unread.reduce((sum, u) => sum + u.unread, 0) - here}
        items={items.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, href: n.href, at: n.createdAt.toISOString(), unread: !n.readAt }))}
      />
      <AccountMenu
        userName={user.name}
        userEmail={user.email}
        businessName={business.name}
        logoId={business.logoId}
        bookingUrl={bookingPageUrl(business)}
        bookingPath={path}
        brands={brands.length > 1 ? brands.map((b) => ({ id: b.id, name: b.name, logoId: b.logoId, current: b.id === business.id })) : []}
      />
    </div>
  );
}

/** This phone or computer: its app, its notifications and the number on the app's icon. */
async function ThisDevice() {
  const signedIn = await getCurrentSession();
  if (!signedIn) return null;
  const { user, session } = signedIn;
  const unread = (await unreadByBrand(user.id)).reduce((sum, u) => sum + u.unread, 0);
  return <KeepUp user={user.id} visit={sha256(`visit ${session.id}`).slice(0, 16)} unread={unread} />;
}

async function Tour() {
  const { user, business } = await requireBusiness();
  return user.tourDoneAt ? null : <DashboardTour name={user.name.split(/\s+/)[0] ?? ""} place={business.dashboardBrand ? business.name : "CalBuz"} />;
}

async function OwnerCreateMenu() {
  const { business } = await requireBusiness();
  return <CreateMenu team={hasTeam(business)} />;
}

async function PlanCard() {
  const { business } = await requireBusiness();
  const plan = onTrial(business) ? "Pro trial" : PLAN_NAME[business.plan];
  return (
    <div className="rounded-[14px] border border-line bg-gradient-to-br from-tint to-surface p-3.5">
      <p className="text-xs font-semibold text-muted">
        You&rsquo;re on the <span className="font-bold text-ink">{plan}</span> plan
      </p>
      {business.plan === "free" ? (
        <Link href="/app/settings/billing" className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold text-brand">
          <Sparkles size={14} /> Upgrade plan
        </Link>
      ) : (
        <Link href="/app/settings/billing" className="mt-2 inline-flex text-sm font-bold text-brand">
          Plan & billing
        </Link>
      )}
    </div>
  );
}

/** The nav, with the Clinic queue page for businesses that run one. */
async function OwnerSidebarNav() {
  const { business } = await requireBusiness();
  const open = openGroups((await cookies()).get(NAV_COOKIE)?.value);
  return <SidebarNav pro={hasPro(business)} clinicQueue={business.clinicQueueEnabled} open={open} />;
}

async function OwnerMobileBar() {
  const { business } = await requireBusiness();
  return <MobileBar pro={hasPro(business)} clinicQueue={business.clinicQueueEnabled} />;
}

const barFallback = <div className="size-9 rounded-full bg-canvas" />;

export default function OwnerLayout({ children }: LayoutProps<"/app">) {
  return (
    // data-clarity-mask: hides everything here in the moment before CalbuzExtras stops a Clarity recording.
    <div className="min-h-screen bg-canvas md:flex" data-clarity-mask="True">
      <CalbuzExtras details />
      <Suspense fallback={null}><Colours /></Suspense>
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-line bg-surface px-4 pb-4 pt-5 md:flex">
        <Link href="/app" className="mb-5 px-2">
          {/* Empty until we know whose logo it is, so CalBuz's never shows first. */}
          <Suspense fallback={<span className="block h-7" />}><DashboardLogo /></Suspense>
        </Link>
        <div className="mb-5" data-tour="create">
          <Suspense fallback={<div className="h-11" />}><OwnerCreateMenu /></Suspense>
        </div>
        <div className="-mx-4 flex-1 scroll-shade overflow-y-auto px-4">
          <Suspense fallback={<SidebarNavView />}>
            <OwnerSidebarNav />
          </Suspense>
        </div>
        <div className="space-y-3 pt-4">
          <Suspense fallback={<SettingsLinkView />}>
            <SettingsLink />
          </Suspense>
          <Suspense fallback={<div className="h-16 rounded-[14px] bg-canvas" />}>
            <PlanCard />
          </Suspense>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* desktop top bar */}
        <header className="sticky top-0 z-30 hidden h-16 items-center justify-end border-b border-line bg-surface/90 px-8 backdrop-blur md:flex">
          <Suspense fallback={barFallback}>
            <TopBarRight />
          </Suspense>
        </header>
        {/* phone header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface/95 px-4 py-2.5 backdrop-blur md:hidden">
          <Link href="/app" className="mr-3 min-w-0">
            <Suspense fallback={<span className="block h-6" />}><DashboardLogo size={24} /></Suspense>
          </Link>
          <Suspense fallback={barFallback}>
            <TopBarRight compact />
          </Suspense>
        </header>

        <main className="px-4 pb-28 pt-5 md:px-8 md:pb-12 md:pt-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>

      <Suspense fallback={null}>
        <Tour />
        <ThisDevice />
      </Suspense>
      <Suspense fallback={<MobileBarView />}>
        <OwnerMobileBar />
      </Suspense>
    </div>
  );
}
