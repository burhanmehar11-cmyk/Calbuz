import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-header";
import { StatusBadge } from "@/app/app/support/status";
import { requireStaff } from "@/server/staff";
import { categoryLabel, listTicketsForStaff } from "@/server/support";
import { Empty, Panel, ago, td, th } from "../ui";

export const metadata: Metadata = { title: "Support" };

const FILTERS = [
  { id: "open", label: "Needs reply" },
  { id: "answered", label: "Waiting for customer" },
  { id: "closed", label: "Closed" },
  { id: "all", label: "All" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];

async function Tickets({ searchParams }: { searchParams: PageProps<"/admin/support">["searchParams"] }) {
  await requireStaff("support.reply", "admin.support");
  const sp = await searchParams;
  const filter: Filter = FILTERS.some((f) => f.id === sp.status) ? (sp.status as Filter) : "open";
  const rows = await listTicketsForStaff(filter);
  const now = new Date();
  return (
    <>
      <nav aria-label="Status" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.id}
            href={`/admin/support?status=${f.id}`}
            aria-current={f.id === filter ? "page" : undefined}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${f.id === filter ? "border-brand bg-tint text-brand" : "border-line text-muted hover:text-ink"}`}
          >
            {f.label}
          </Link>
        ))}
      </nav>
      <Panel pad={false}>
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full" data-testid="support-tickets">
              <thead className="border-b border-line">
                <tr>
                  <th className={th}>Request</th>
                  <th className={th}>From</th>
                  <th className={th}>Type</th>
                  <th className={th}>Status</th>
                  <th className={th}>Last message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.ticket.id}>
                    <td className={td}>
                      <Link href={`/admin/support/${r.ticket.id}`} className="font-semibold text-brand">
                        #{r.ticket.number} {r.ticket.subject}
                      </Link>
                      <span className="block text-xs text-muted">{r.messages} message{r.messages === 1 ? "" : "s"}</span>
                    </td>
                    <td className={td}>
                      {r.userName}
                      <span className="block text-xs text-muted">{r.business ?? "No workspace"}</span>
                    </td>
                    <td className={td}>{categoryLabel(r.ticket.category)}</td>
                    <td className={td}>
                      <StatusBadge staff status={r.ticket.status} />
                    </td>
                    <td className={td}>{ago(r.ticket.lastMessageAt, now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-5">
            <Empty>{filter === "open" ? "No requests waiting for a reply." : "Nothing here."}</Empty>
          </div>
        )}
      </Panel>
    </>
  );
}

export default function SupportPage(props: PageProps<"/admin/support">) {
  return (
    <>
      <h1 className="mb-1 text-[34px] font-bold tracking-[-0.02em]">Support</h1>
      <p className="mb-5 text-muted">Requests from CalBuz accounts. Replies are emailed from the CalBuz address.</p>
      <Suspense fallback={<PageSkeleton />}>
        <Tickets searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
