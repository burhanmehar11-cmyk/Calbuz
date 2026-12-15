import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { formatDate, formatTime } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { categoryLabel, getTicketForUser } from "@/server/support";
import { closeTicket } from "../actions";
import { ReplyForm } from "../forms";
import { StatusBadge } from "../status";

export const metadata: Metadata = { title: "Support request" };

async function Ticket({ params, searchParams }: PageProps<"/app/support/[id]">) {
  const [{ id }, sp, { user, business }] = await Promise.all([params, searchParams, requireBusiness()]);
  const data = await getTicketForUser(user.id, id);
  if (!data) notFound();
  const { ticket, messages } = data;
  const tz = business.timezone;
  const closed = ticket.status === "closed";
  return (
    <div className="max-w-3xl space-y-5">
      <Link href="/app/support" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand">
        <ArrowLeft size={15} /> All requests
      </Link>
      {sp.sent ? (
        <p role="status" className="rounded-[12px] border border-success/40 bg-success/10 p-3 text-sm font-semibold">
          Sent. We&rsquo;ve emailed you a copy and will reply soon.
        </p>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink">{ticket.subject}</h2>
          <p className="text-sm text-muted">#{ticket.number} · {categoryLabel(ticket.category)}</p>
        </div>
        <StatusBadge status={ticket.status} />
      </div>
      <ol className="space-y-3" aria-label="Conversation">
        {messages.map((m) => (
          <li
            key={m.id}
            className={`rounded-[16px] border p-4 ${m.author === "staff" ? "border-brand/30 bg-tint" : "border-line bg-surface"}`}
          >
            <p className="mb-1.5 text-xs font-bold text-muted">
              {m.author === "staff" ? "CalBuz team" : "You"} · {formatDate(m.createdAt, tz)}, {formatTime(m.createdAt, tz)}
            </p>
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink">{m.body}</p>
          </li>
        ))}
      </ol>
      <div className="card p-5">
        <ReplyForm id={ticket.id} label={closed ? "Reopen and send" : "Send reply"} />
      </div>
      <form action={closeTicket.bind(null, ticket.id, closed)}>
        <button className="btn-ghost btn-sm text-muted">{closed ? "Reopen request" : "Mark as solved"}</button>
      </form>
    </div>
  );
}

export default function TicketPage(props: PageProps<"/app/support/[id]">) {
  return (
    <>
      <PageHeader title="Help & support" />
      <Suspense fallback={<PageSkeleton />}>
        <Ticket {...props} />
      </Suspense>
    </>
  );
}
