import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { PageSkeleton } from "@/components/page-header";
import { StatusBadge } from "@/app/app/support/status";
import { roleCan } from "@/lib/staff-roles";
import { requireStaff } from "@/server/staff";
import { categoryLabel, getTicketForStaff } from "@/server/support";
import { KV, Panel, utc } from "../../ui";
import { staffSetStatus } from "../actions";
import { StaffReplyForm } from "../reply-form";

export const metadata: Metadata = { title: "Support request" };

async function Ticket({ params }: { params: PageProps<"/admin/support/[id]">["params"] }) {
  const ctx = await requireStaff("support.reply", "admin.support.ticket");
  const { id } = await params;
  const data = await getTicketForStaff(id);
  if (!data) notFound();
  const { ticket, messages, user, business } = data;
  const closed = ticket.status === "closed";
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <ol className="space-y-3" aria-label="Conversation">
          {messages.map((m) => (
            <li key={m.id} className={`rounded-[16px] border p-4 ${m.author === "staff" ? "border-brand/30 bg-tint" : "border-line bg-surface"}`}>
              <p className="mb-1.5 text-xs font-bold text-muted">
                {m.author === "staff" ? "CalBuz team" : user.name} · {utc(m.createdAt)}
              </p>
              <p className="whitespace-pre-line text-[15px] leading-relaxed">{m.body}</p>
            </li>
          ))}
        </ol>
        <Panel title="Reply">
          <StaffReplyForm id={ticket.id} name={user.name} />
        </Panel>
      </div>
      <div className="space-y-4">
        <Panel title="Request">
          <KV
            rows={[
              ["Status", <StatusBadge key="s" staff status={ticket.status} />],
              ["Type", categoryLabel(ticket.category)],
              ["From", user.name],
              ["Email", roleCan(ctx.staff.role, "customers.reveal") ? user.email : "Hidden for your role"],
              ["Workspace", business ? <Link key="b" className="font-semibold text-brand" href={`/admin/customers/${business.id}`}>{business.name}</Link> : "None"],
              ["Plan", business?.plan ?? "—"],
              ["Opened", utc(ticket.createdAt)],
            ]}
          />
          <form action={staffSetStatus.bind(null, ticket.id, closed ? "open" : "closed")} className="mt-4">
            <button className="btn-secondary btn-sm">{closed ? "Reopen" : "Close without reply"}</button>
          </form>
        </Panel>
      </div>
    </div>
  );
}

export default function TicketPage(props: PageProps<"/admin/support/[id]">) {
  return (
    <>
      <Link href="/admin/support" className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand">
        <ArrowLeft size={15} /> Support
      </Link>
      <Suspense fallback={<PageSkeleton />}>
        <TicketTitle params={props.params} />
        <Ticket params={props.params} />
      </Suspense>
    </>
  );
}

async function TicketTitle({ params }: { params: PageProps<"/admin/support/[id]">["params"] }) {
  await requireStaff("support.reply", "admin.support.ticket");
  const data = await getTicketForStaff((await params).id);
  if (!data) return null;
  return (
    <h1 className="mb-5 text-[28px] font-bold tracking-[-0.02em]">
      #{data.ticket.number} {data.ticket.subject}
    </h1>
  );
}
