import { hasTeam } from "@/lib/access";
import { PlanLock } from "@/components/plan-lock";
import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { after } from "next/server";
import { and, count, eq } from "drizzle-orm";
import { AlertTriangle, FlaskConical } from "lucide-react";
import { db } from "@/db";
import { bookings } from "@/db/schema";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { positionOf } from "@/lib/queue";
import { dateKeyInZone, formatDateKey, formatTime } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { kickDispatch, schedulerStatus } from "@/server/message-jobs";
import { deskLines } from "@/server/queue";
import { senderStatus } from "@/server/whatsapp";
import { whatsappConnection } from "@/server/whatsapp-connect";
import { AutoRefresh, DeskButton } from "./desk-controls";

export const metadata: Metadata = { title: "Clinic queue" };

async function Desk() {
  const { business } = await requireBusiness();
  if (!hasTeam(business)) return <PlanLock feature="Clinic queue" team />;
  if (!business.clinicQueueEnabled) {
    return (
      <div className="card p-6 text-center">
        <p className="font-semibold">The clinic queue is off.</p>
        <p className="mt-1 text-sm text-muted">Turn it on to give confirmed patients a ticket and a live wait on their phone.</p>
        <Link href="/app/settings" className="btn-primary mt-4">
          Open settings
        </Link>
      </div>
    );
  }
  const now = new Date();
  const tz = business.timezone;
  const today = dateKeyInZone(now, tz);
  const [lines, scheduler, [{ awaiting }]] = await Promise.all([
    deskLines(business, today),
    schedulerStatus(now),
    db
      .select({ awaiting: count() })
      .from(bookings)
      .where(and(eq(bookings.businessId, business.id), eq(bookings.status, "pending_approval"))),
  ]);
  const sender = senderStatus();
  const own = await whatsappConnection(business.id);
  // An open desk keeps due WhatsApp messages moving (throttled per business).
  after(() => kickDispatch(business.id));

  return (
    <>
      <AutoRefresh />
      <p className="-mt-4 mb-5 text-muted">{formatDateKey(today)}</p>

      {own?.status === "active" ? null : own ? (
        <Banner tone="warn" title="WhatsApp disconnected">
          Your WhatsApp number was disconnected in the WhatsApp Business app.{" "}
          <Link href="/app/integrations" className="font-semibold underline">Reconnect it in Integrations</Link>.
        </Banner>
      ) : sender.mode === "missing" ? (
        <Banner tone="warn" title="Setup required: WhatsApp sender">
          Messages wait in the queue until a sender is set up.{" "}
          <Link href="/app/integrations" className="font-semibold underline">Connect your WhatsApp Business number</Link> by scanning a QR code. The queue itself works.
        </Banner>
      ) : sender.mode === "mock" ? (
        <Banner tone="info" title="Test mode: WhatsApp messages are simulated">
          Nothing is sent to patients. Set the WhatsApp Business Platform settings to send for real.
        </Banner>
      ) : null}
      {!scheduler.ok ? (
        <Banner tone="warn" title="Setup required: message scheduler">
          {scheduler.configured
            ? `No scheduler run in the last 10 minutes${scheduler.lastRun ? ` (last ${formatTime(scheduler.lastRun, tz)})` : ""}.`
            : "CRON_SECRET isn’t set."}{" "}
          Follow-ups need /api/cron/messages called every minute. Turn alerts also go out while this page is open.
        </Banner>
      ) : null}
      {awaiting > 0 ? (
        <p className="mb-4 text-sm text-muted">
          {awaiting} request{awaiting === 1 ? "" : "s"} awaiting approval {awaiting === 1 ? "isn’t" : "aren’t"} in the line yet.{" "}
          <Link className="font-semibold text-brand" href="/app/bookings">
            Review
          </Link>
        </p>
      ) : null}

      {lines.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="font-semibold">No tickets today yet.</p>
          <p className="mt-1 text-sm text-muted">Confirmed 1:1 bookings and walk-ins for today get a ticket and appear here.</p>
          <Link href="/app/bookings/new" className="btn-secondary mt-4">
            Add a walk-in
          </Link>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {lines.map((line) => {
            const serving = line.view.serving ? line.rows.get(line.view.serving.id)! : null;
            const done = [...line.view.completed, ...line.view.noShows].sort((a, b) => a.ticket - b.ticket);
            return (
              <section key={line.key} className="card overflow-hidden" aria-label={`Queue for ${line.doctor}`} data-testid="desk-line">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
                  <div>
                    <h2 className="font-bold">{line.doctor}</h2>
                    <p className="text-sm text-muted">
                      {line.view.waiting.length} waiting · {line.view.completed.length} seen
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {line.delayMinutes > 0 ? (
                      <span className="badge bg-accent/20 text-ink" data-testid="desk-delay">
                        +{line.delayMinutes} min late
                      </span>
                    ) : null}
                    <DeskButton action={{ type: "delay", key: line.key, minutes: 10 }} className="btn-secondary btn-sm">
                      +10 min
                    </DeskButton>
                    {line.delayMinutes > 0 ? (
                      <DeskButton action={{ type: "clear_delay", key: line.key }} className="btn-ghost btn-sm">
                        Clear
                      </DeskButton>
                    ) : null}
                  </div>
                </header>

                <div className="bg-tint px-5 py-4">
                  <p className="text-xs font-bold uppercase tracking-[0.08em] text-muted">Now serving</p>
                  {serving ? (
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-3xl font-bold tabular-nums text-brand" data-testid="desk-serving">
                          #{serving.ticket}
                        </p>
                        <p className="text-sm">
                          {serving.clientName} · {serving.serviceName}
                          {serving.calledAt ? <span className="text-muted"> · called {formatTime(serving.calledAt, tz)}</span> : null}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <DeskButton action={{ type: "finish", bookingId: serving.id }} className="btn-primary btn-sm">
                          Finish visit
                        </DeskButton>
                        <DeskButton action={{ type: "no_show", bookingId: serving.id }} className="btn-ghost btn-sm">
                          No-show
                        </DeskButton>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-muted" data-testid="desk-serving">
                        Nobody with the doctor
                      </p>
                      {line.view.waiting[0] ? (
                        <DeskButton action={{ type: "call_next", key: line.key }} className="btn-primary btn-sm">
                          Call next (#{line.view.waiting[0].ticket})
                        </DeskButton>
                      ) : null}
                    </div>
                  )}
                </div>

                <div className="px-5 py-3">
                  <p className="text-xs font-bold uppercase tracking-[0.08em] text-muted">Waiting</p>
                  {line.view.waiting.length === 0 ? (
                    <p className="py-2 text-sm text-muted">Nobody waiting.</p>
                  ) : (
                    <ol className="divide-y divide-line">
                      {line.view.waiting.map((w) => {
                        const r = line.rows.get(w.id)!;
                        const est = positionOf(line.view, w.id, now, line.delayMinutes).estimatedStart;
                        return (
                          <li key={w.id} className="flex flex-wrap items-center gap-3 py-2" data-testid="desk-waiting">
                            <span className="w-12 text-lg font-bold tabular-nums">#{w.ticket}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold">{r.clientName}</span>
                              <span className="block text-xs text-muted">
                                Booked {formatTime(w.startAt, tz)} · {r.source === "online" ? "online" : "front desk"}
                                {est ? ` · est. ${formatTime(est, tz)}` : ""}
                              </span>
                            </span>
                            {!serving ? (
                              <DeskButton action={{ type: "call", bookingId: w.id }} className="btn-secondary btn-sm">
                                Call
                              </DeskButton>
                            ) : null}
                            <DeskButton action={{ type: "no_show", bookingId: w.id }} className="btn-ghost btn-sm">
                              No-show
                            </DeskButton>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>

                {done.length > 0 ? (
                  <details className="border-t border-line px-5 py-3">
                    <summary className="cursor-pointer text-sm font-semibold">
                      Completed {line.view.completed.length}
                      {line.view.noShows.length ? ` · No-shows ${line.view.noShows.length}` : ""}
                    </summary>
                    <ul className="mt-2 space-y-1.5 text-sm">
                      {done.map((d) => {
                        const r = line.rows.get(d.id)!;
                        return (
                          <li key={d.id} className="flex items-center gap-3">
                            <span className="w-12 font-semibold tabular-nums">#{d.ticket}</span>
                            <span className="min-w-0 flex-1 truncate">{r.clientName}</span>
                            {d.status === "no_show" ? (
                              <>
                                <span className="badge bg-alert/10 text-alert">No-show</span>
                                <DeskButton action={{ type: "return", bookingId: d.id }} className="btn-ghost btn-sm">
                                  Back in line
                                </DeskButton>
                              </>
                            ) : (
                              <span className="badge bg-success/10 text-success">Seen</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

function Banner({ tone, title, children }: { tone: "warn" | "info"; title: string; children: React.ReactNode }) {
  const Icon = tone === "warn" ? AlertTriangle : FlaskConical;
  return (
    <div
      role="status"
      className={`mb-4 flex gap-3 rounded-[12px] border p-4 text-sm ${tone === "warn" ? "border-accent/50 bg-accent/10" : "border-line bg-surface"}`}
    >
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden />
      <div>
        <p className="font-semibold">{title}</p>
        <p className="text-muted">{children}</p>
      </div>
    </div>
  );
}

export default function QueuePage() {
  return (
    <>
      <PageHeader title="Clinic queue" subtitle="Today’s line for each doctor. Patients see ticket numbers only." />
      <Suspense fallback={<PageSkeleton />}>
        <Desk />
      </Suspense>
    </>
  );
}
