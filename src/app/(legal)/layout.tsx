import Link from "next/link";
import { CalbuzExtras } from "@/components/calbuz-extras";
import { Logo } from "@/components/logo";

export default function LegalLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-screen">
      <CalbuzExtras />
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-5 py-4">
          <Link href="/" aria-label="CalBuz home">
            <Logo size={28} />
          </Link>
          <nav className="flex flex-wrap gap-4 text-sm font-bold text-muted" aria-label="Help and policies">
            <Link href="/support" className="hover:text-brand">Support</Link>
            <Link href="/privacy" className="hover:text-brand">Privacy</Link>
            <Link href="/terms" className="hover:text-brand">Terms</Link>
            <Link href="/refunds" className="hover:text-brand">Refunds</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-12 text-[16px] leading-relaxed text-ink [&_a]:font-semibold [&_a]:text-brand [&_h1]:text-4xl [&_h1]:font-bold [&_h1]:tracking-[-0.03em] [&_h2]:mb-2 [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:mb-1 [&_h3]:mt-6 [&_h3]:font-bold [&_li]:mt-1.5 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-6">
        {children}
      </main>
    </div>
  );
}
