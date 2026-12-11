import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { CheckCircle2, Clock3, MessageCircleWarning, Ticket } from "lucide-react";
import { PageSkeleton } from "@/components/page-header";
import { queueStats } from "@/server/admin/queue-stats";
import { schedulerStatus } from "@/server/message-jobs";
import { requireStaff } from "@/server/staff";
import { senderStatus } from "@/server/whatsapp";
import { Empty, Freshness, Panel, Pill, Stat, ago, td, th } from "../ui";

export const metadata: Metadata = { title: "Clinic queue" };

const KINDS = [
  ["queue_ticket", "Ticket"],
  ["turn_alert", "Turn alert"],
  ["follow_up", "Follow-up"],
] as const;

async function Queue() {
  await requireStaff("bookings.view", "admin.queue");
  const now = new Date();
  const [s, scheduler] = await Promise.all([queueStats(now), schedulerStatus(now)]);
  const sender = senderStatus();
  const failed24 = KINDS.reduce((n, [k]) => n + s.job(k, "failed"), 0);

  return (
    <>
      <h1 className="mb-1 text-[34px] font-bold tracking-[-0.02em]">Clinic queue</h1>
      <p className="mb-5 flex flex-wrap items-center gap-2 text-muted">
        {s.clinics} workspace{s.clinics === 1 ? "" : "s"} with the queue on · <Freshness now={now} />
      </p>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Tickets issued" icon={Ticket} value={s.tickets} sub={`${s.called} called · ${s.noShows} no-shows (24 h)`} />
        <Stat label="Visits completed" icon={CheckCircle2} value={s.completed} sub={`Last 24 hours · ${s.delays} delays added`} />
        <Stat
          label="Pending messages"
          icon={Clock3}
          value={KINDS.reduce((n, [k]) => n + (s.pending[k] ?? 0), 0)}
          sub={`${s.overdue} overdue by 5+ min`}
        />
        <Stat label="Send failures" icon={MessageCircleWarning} value={failed24} sub="Last 24 hours" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="WhatsApp automation">
          <table className="w-full">
            <thead className="border-b border-line">
              <tr>
                <th className={th}>Message</th>
                <th className={th}>Pending</th>
                <th className={th}>Sent 24 h</th>
                <th className={th}>Skipped 24 h</th>
                <th className={th}>Failed 24 h</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {KINDS.map(([k, label]) => (
                <tr key={k}>
                  <td className={`${td} font-bold`}>{label}</td>
                  <td className={`${td} font-mono`}>{s.pending[k] ?? 0}</td>
                  <td className={`${td} font-mono`}>{s.job(k, "sent")}</td>
                  <td className={`${td} font-mono`}>{s.job(k, "skipped")}</td>
                  <td className={`${td} font-mono`}>{s.job(k, "failed")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel title="Setup">
          <ul className="space-y-3 text-[14px]">
            <li className="flex items-start justify-between gap-3">
              <span>
                <span className="block font-bold">WhatsApp sender</span>
                <span className="text-muted">
                  {sender.mode === "cloud"
                    ? "WhatsApp Business Platform (Cloud API)"
                    : sender.mode === "mock"
                      ? "Mock sender: nothing reaches patients"
                      : `Set ${sender.missing.join(", ")}`}
                </span>
              </span>
              <Pill tone={sender.mode === "cloud" ? "good" : sender.mode === "mock" ? "info" : "warn"}>
                {sender.mode === "cloud" ? "Live" : sender.mode === "mock" ? "Test mode" : "Setup required"}
              </Pill>
            </li>
            <li className="flex items-start justify-between gap-3">
              <span>
                <span className="block font-bold">Message scheduler</span>
                <span className="text-muted">
                  {!scheduler.configured
                    ? "Set CRON_SECRET and call /api/cron/messages every minute"
                    : scheduler.lastRun
                      ? `Last run ${ago(scheduler.lastRun, now)}`
                      : "Never ran: call /api/cron/messages every minute"}
                </span>
              </span>
              <Pill tone={scheduler.ok ? "good" : "warn"}>{scheduler.ok ? "Running" : "Setup required"}</Pill>
            </li>
          </ul>
        </Panel>
      </div>

      <div className="mt-4">
        <Panel title="Recent send failures" pad={false}>
          {s.failures.length === 0 ? (
            <div className="px-5 pb-5">
              <Empty>No failed sends.</Empty>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px]">
                <thead className="border-y border-line bg-canvas/60">
                  <tr>
                    <th className={th}>When</th>
                    <th className={th}>Message</th>
                    <th className={th}>Reason</th>
                    <th className={th}>Attempts</th>
                    <th className={th}>Workspace</th>
                    <th className={th}>Booking</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {s.failures.map((f) => (
                    <tr key={f.id}>
                      <td className={`${td} text-muted`}>{ago(f.at, now)}</td>
                      <td className={td}>{KINDS.find(([k]) => k === f.kind)?.[1] ?? f.kind}</td>
                      <td className={`${td} font-mono text-[13px]`}>{f.reason ?? "—"}</td>
                      <td className={`${td} font-mono`}>{f.attempts}</td>
                      <td className={td}>
                        <Link href={`/admin/customers/${f.workspaceId}`} className="hover:text-brand">
                          {f.workspace}
                        </Link>
                      </td>
                      <td className={td}>
                        <Link href={`/admin/bookings/${f.bookingId}`} className="font-mono text-[13px] hover:text-brand">
                          {f.bookingId.slice(0, 8)}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="px-5 py-3 text-[13px] text-muted">Reason codes only. Patient names, numbers and message text are never logged here.</p>
        </Panel>
      </div>
    </>
  );
}

export default function AdminQueuePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Queue />
    </Suspense>
  );
}
