import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BookOpen, Mail } from "lucide-react";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { formatDate } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { helloAddress } from "@/server/platform-email";
import { categoryLabel, listTicketsForUser, SUPPORT_CATEGORIES } from "@/server/support";
import { NewTicketForm } from "./forms";
import { StatusBadge } from "./status";

export const metadata: Metadata = { title: "Help & support" };

async function Support() {
  const { user, business } = await requireBusiness();
  const tickets = await listTicketsForUser(user.id);
  const hello = helloAddress();
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <section className="card p-5">
          <h2 className="font-bold text-ink">Message the CalBuz team</h2>
          <p className="mt-1 text-sm text-muted">A real person reads every message. We usually answer within one working day, by email and here.</p>
          <div className="mt-4">
            <NewTicketForm categories={SUPPORT_CATEGORIES.map((c) => ({ id: c.id, label: c.label }))} />
          </div>
        </section>
        <section>
          <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.08em] text-muted">Your requests</h2>
          {tickets.length ? (
            <ul className="card divide-y divide-line" data-testid="tickets">
              {tickets.map((t) => (
                <li key={t.id}>
                  <Link href={`/app/support/${t.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-canvas">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">{t.subject}</span>
                      <span className="block text-xs text-muted">
                        #{t.number} · {categoryLabel(t.category)} · {formatDate(t.lastMessageAt, business.timezone)}
                      </span>
                    </span>
                    <StatusBadge status={t.status} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="card p-5 text-sm text-muted">No requests yet.</p>
          )}
        </section>
      </div>
      <aside className="space-y-4">
        <Link href="/help" target="_blank" className="card flex gap-3 p-4 hover:border-edge">
          <BookOpen size={20} className="mt-0.5 shrink-0 text-brand" />
          <span>
            <span className="block font-bold text-ink">Help centre</span>
            <span className="block text-sm text-muted">Step-by-step guides for setting up and sharing your booking page.</span>
          </span>
        </Link>
        <a href={`mailto:${hello}`} className="card flex gap-3 p-4 hover:border-edge">
          <Mail size={20} className="mt-0.5 shrink-0 text-brand" />
          <span>
            <span className="block font-bold text-ink">Email us</span>
            <span className="block text-sm text-muted">{hello}</span>
          </span>
        </a>
      </aside>
    </div>
  );
}

export default function SupportPage() {
  return (
    <>
      <PageHeader title="Help & support" subtitle="Ask a question, report a problem or suggest an idea." />
      <Suspense fallback={<PageSkeleton />}>
        <Support />
      </Suspense>
    </>
  );
}
