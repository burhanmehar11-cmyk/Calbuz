import Link from "next/link";
import { CATEGORY_LABELS, eventLabel } from "@/lib/event-labels";
import { shortId } from "@/lib/mask";
import type { EventRow } from "@/server/admin/queries";
import { Empty, Mono, Pill, resultTone, td, th, utc } from "./ui";

const ACTOR_LABELS: Record<string, string> = {
  user: "Customer",
  client: "Client",
  worker: "Worker",
  system: "System",
  anonymous: "Visitor",
};

function actorLabel(row: EventRow): string {
  const e = row.event;
  if (e.actorType === "staff") return row.actorName ?? "Staff";
  if (e.actorType === "worker" || e.actorType === "system") return `${ACTOR_LABELS[e.actorType]} · ${e.actorId ?? "—"}`;
  return ACTOR_LABELS[e.actorType] ?? e.actorType;
}

function targetHref(row: EventRow): string | null {
  const e = row.event;
  if (e.targetType === "booking" && e.targetId) return `/admin/bookings/${e.targetId}`;
  if (e.targetType === "workspace" && e.targetId) return `/admin/customers/${e.targetId}`;
  if (e.targetType === "user" && e.targetId) return `/admin/customers/users/${e.targetId}`;
  if (e.businessId) return `/admin/customers/${e.businessId}`;
  return null;
}

/** Event rows: time (UTC), action, workspace, actor, category, result, link to the record. */
export function ActivityTable({
  rows,
  showWorkspace = true,
  contacts = false,
}: {
  rows: EventRow[];
  showWorkspace?: boolean;
  contacts?: boolean;
}) {
  if (rows.length === 0) return <Empty>No events recorded for this view yet.</Empty>;
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[720px]">
        <thead className="border-y border-line bg-canvas/60">
          <tr>
            <th className={th}>Time · UTC</th>
            <th className={th}>Action</th>
            {showWorkspace ? <th className={th}>Workspace</th> : null}
            <th className={th}>Actor</th>
            <th className={th}>Category</th>
            <th className={th}>Result</th>
            <th className={th}>
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => {
            const e = row.event;
            const href = targetHref(row);
            return (
              <tr key={e.id} className="hover:bg-canvas/60">
                <td className={td}>
                  <Mono title={e.occurredAt.toISOString()}>{utc(e.occurredAt)}</Mono>
                </td>
                <td className={`${td} font-bold`}>
                  {eventLabel(e.key, e.result)}
                  {e.reasonCode ? (
                    <span className="ml-1.5 font-mono text-[12px] font-normal text-muted">{e.reasonCode}</span>
                  ) : null}
                </td>
                {showWorkspace ? (
                  <td className={td}>
                    {e.businessId ? (
                      <Link href={`/admin/customers/${e.businessId}`} className="hover:text-brand">
                        {row.businessName ?? <Mono>{shortId(e.businessId)}</Mono>}
                      </Link>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                ) : null}
                <td className={`${td} text-muted`}>
                  {contacts && e.actorType === "user" && row.actorEmail ? (
                    <Link className="font-medium text-brand" href={`/admin/customers/users/${e.actorId}`}>
                      {row.actorEmail}
                      <span className="block text-xs text-muted">{row.signupSource ?? "Unknown source"}</span>
                    </Link>
                  ) : (
                    actorLabel(row)
                  )}
                </td>
                <td className={`${td} text-muted`}>{CATEGORY_LABELS[e.category] ?? e.category}</td>
                <td className={td}>
                  <Pill tone={resultTone(e.result)}>{e.result}</Pill>
                </td>
                <td className={`${td} text-right`}>
                  {href ? (
                    <Link
                      href={href}
                      className="text-sm font-bold text-brand"
                      aria-label={`Open ${eventLabel(e.key)} record`}
                    >
                      Open
                    </Link>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
