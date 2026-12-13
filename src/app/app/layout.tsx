import { hasPro, hasTeam, onTrial } from "@/lib/access";
import { Suspense } from "react";
import Link from "next/link";
import { ExternalLink, Sparkles } from "lucide-react";
import { Logo } from "@/components/logo";
import { requireBusiness } from "@/server/auth";
import { appUrl } from "@/server/messages";
import { PLAN_NAME } from "@/server/billing/paddle";
import { MobileBar, MobileBarView, SettingsLink, SettingsLinkView, SidebarNav, SidebarNavView } from "./nav";
import { AccountMenu, CreateMenu } from "./shell-menus";

async function TopBarRight({ compact = false }: { compact?: boolean }) {
  const { user, business } = await requireBusiness();
  const path = `/${business.slug}`;
  return (
    <div className="flex items-center gap-2">
      {compact ? (
        <CreateMenu compact team={hasTeam(business)} />
      ) : (
        <Link href={path} target="_blank" className="btn-secondary btn-sm hidden lg:inline-flex">
          <ExternalLink size={15} /> View booking page
        </Link>
      )}
      <AccountMenu
        userName={user.name}
        userEmail={user.email}
        businessName={business.name}
        logoId={business.logoId}
        bookingUrl={appUrl(path)}
        bookingPath={path}
      />
    </div>
  );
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
  return <SidebarNav pro={hasPro(business)} clinicQueue={business.clinicQueueEnabled} />;
}

async function OwnerMobileBar() {
  const { business } = await requireBusiness();
  return <MobileBar pro={hasPro(business)} clinicQueue={business.clinicQueueEnabled} />;
}

const barFallback = <div className="size-9 rounded-full bg-canvas" />;

export default function OwnerLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="min-h-screen bg-canvas md:flex">
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-line bg-surface px-4 pb-4 pt-5 md:flex">
        <Link href="/app" className="mb-5 px-2">
          <Logo />
        </Link>
        <div className="mb-5">
          <Suspense fallback={<div className="h-11" />}><OwnerCreateMenu /></Suspense>
        </div>
        <div className="-mx-4 flex-1 overflow-y-auto px-4">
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
          <Link href="/app">
            <Logo size={24} />
          </Link>
          <Suspense fallback={barFallback}>
            <TopBarRight compact />
          </Suspense>
        </header>

        <main className="px-4 pb-28 pt-5 md:px-8 md:pb-12 md:pt-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>

      <Suspense fallback={<MobileBarView />}>
        <OwnerMobileBar />
      </Suspense>
    </div>
  );
}
