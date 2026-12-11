import { Suspense } from "react";
import Link from "next/link";
import { ExternalLink, LogOut } from "lucide-react";
import { Logo } from "@/components/logo";
import { requireBusiness } from "@/server/auth";
import { logout } from "../(auth)/actions";
import { OwnerNav, OwnerNavView } from "./nav";

async function BusinessBadge() {
  const { business } = await requireBusiness();
  return (
    <div className="rounded-[12px] bg-canvas p-3">
      <p className="truncate text-sm font-bold">{business.name}</p>
      <Link
        href={`/${business.slug}`}
        target="_blank"
        className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-brand"
      >
        calbuz.com/{business.slug} <ExternalLink size={12} />
      </Link>
    </div>
  );
}

export default function OwnerLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-white p-4 md:flex">
        <Link href="/app" className="mb-6 px-2 pt-1">
          <Logo />
        </Link>
        <Suspense fallback={<OwnerNavView variant="rail" />}>
          <OwnerNav variant="rail" />
        </Suspense>
        <div className="mt-auto space-y-3">
          <Suspense fallback={<div className="h-16 rounded-[12px] bg-canvas" />}>
            <BusinessBadge />
          </Suspense>
          <form action={logout}>
            <button type="submit" className="btn-ghost btn-sm w-full justify-start text-muted">
              <LogOut size={16} /> Log out
            </button>
          </form>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-white/95 px-4 py-3 backdrop-blur md:hidden">
        <Logo size={24} />
        <form action={logout}>
          <button type="submit" className="btn-ghost btn-sm text-muted" aria-label="Log out">
            <LogOut size={16} />
          </button>
        </form>
      </header>

      <main className="min-w-0 flex-1 px-4 pb-24 pt-5 md:px-8 md:pb-10 md:pt-8">
        <div className="mx-auto max-w-4xl">{children}</div>
      </main>
      <Suspense fallback={<OwnerNavView variant="bar" />}>
        <OwnerNav variant="bar" />
      </Suspense>
    </div>
  );
}
