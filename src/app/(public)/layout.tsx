import Link from "next/link";
import { CalbuzExtras } from "@/components/calbuz-extras";
import { SiteNav } from "@/components/landing/site-nav";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="theme-light min-h-screen bg-white text-ink">
      <CalbuzExtras />
      <SiteNav />
      <main>{children}</main>
      <footer className="border-t border-line">
        <nav aria-label="Footer" className="mx-auto flex max-w-6xl flex-wrap gap-x-6 gap-y-3 px-5 py-10 text-sm font-semibold text-muted [&_a:hover]:text-brand">
          <Link className="mr-auto text-ink" href="/">CalBuz</Link>
          <Link href="/features">Features</Link>
          <Link href="/integrations">Integrations</Link>
          <Link href="/developers">API docs</Link>
          <Link href="/solutions">Solutions</Link>
          <Link href="/blog">Blog</Link>
          <Link href="/help">Scheduling guides</Link>
          <Link href="/pricing">Pricing</Link>
          <Link href="/support">Support</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
      </footer>
    </div>
  );
}
