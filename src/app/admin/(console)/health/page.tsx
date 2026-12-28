import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { CalendarClock, MailWarning, RefreshCw, Timer } from "lucide-react";
import { PageSkeleton } from "@/components/page-header";
import { googleConfigured } from "@/server/google";
import { aiMocked, aiReady } from "@/server/ai/client";
import { aiTotals, dailyLimit } from "@/server/ai/usage";
import { attentionQueue, eventCounts, lastEvent } from "@/server/admin/queries";
import { checkDatabase } from "@/server/db-check";
import { mailTransportName } from "@/server/email";
import { adminEmails, requireStaff } from "@/server/staff";
import { schedulerStatus } from "@/server/message-jobs";
import { senderStatus } from "@/server/whatsapp";
import { db as database } from "@/db";
import { integrationConnections, payments } from "@/db/schema";
import { count, gte } from "drizzle-orm";
import { missingSetup, PROVIDERS } from "@/server/integrations/providers";
import { sealingConfigured } from "@/server/integrations/seal";
import { countDevices } from "@/server/push";
import { paypalMissingSetup } from "@/server/payments";
import { stripeMissingSetup } from "@/server/payments/stripe";
import { Freshness, Panel, Pill, Stat, ago, td, th, type Tone } from "../ui";

export const metadata: Metadata = { title: "System health" };

async function Health() {
  await requireStaff("health.view", "admin.health");
  const now = new Date();
  const dayAgo = new Date(now.getTime() - 24 * 3_600_000);
  const [db, job, counts, queue, scheduler, ai, aiFailure, devices, pushFailure] = await Promise.all([
    checkDatabase(),
    lastEvent("job.reminders.run"),
    eventCounts(["messaging.confirmation_email", "messaging.reminder_email", "account.login"], dayAgo),
    attentionQueue(now),
    schedulerStatus(now),
    aiTotals(now),
    lastEvent("ai.failed"),
    countDevices(),
    lastEvent("push.failed"),
  ]);
  const aiFailing = !!aiFailure && aiFailure.at > dayAgo;
  const pushFailing = !!pushFailure && pushFailure.at > dayAgo;
  const links = await database
    .select({ provider: integrationConnections.provider, status: integrationConnections.status, n: count() })
    .from(integrationConnections)
    .groupBy(integrationConnections.provider, integrationConnections.status);
  const isPay = (p: string) => p === "stripe" || p === "paypal";
  const calLinks = links.filter((r) => !isPay(r.provider));
  const payLinks = links.filter((r) => isPay(r.provider));
  const linked = calLinks.reduce((a, r) => a + r.n, 0);
  const brokenLinks = calLinks.filter((r) => r.status !== "active").reduce((a, r) => a + r.n, 0);
  const unready = Object.values(PROVIDERS).filter((p) => p.kind !== "payment" && missingSetup(p).length);
  const payReady = payLinks.filter((r) => r.status === "active").reduce((a, r) => a + r.n, 0);
  const payWaiting = payLinks.filter((r) => r.status === "pending").reduce((a, r) => a + r.n, 0);
  const payBroken = payLinks.filter((r) => r.status === "error").reduce((a, r) => a + r.n, 0);
  const payUnready = [
    stripeMissingSetup().length ? "Stripe" : null,
    paypalMissingSetup().length ? "PayPal" : null,
  ].filter((x): x is string => !!x);
  const recentPayments = await database
    .select({ status: payments.status, n: count() })
    .from(payments)
    .where(gte(payments.createdAt, new Date(now.getTime() - 86_400_000)))
    .groupBy(payments.status);
  const paidToday = recentPayments.find((r) => r.status === "paid")?.n ?? 0;
  const failedPay = recentPayments.find((r) => r.status === "failed")?.n ?? 0;
  const sender = senderStatus();
  const n = (key: string, result: string) => counts.find((c) => c.key === key && c.result === result)?.n ?? 0;
  const failedSends = n("messaging.confirmation_email", "failed") + n("messaging.reminder_email", "failed");
  const sent = n("messaging.confirmation_email", "ok") + n("messaging.reminder_email", "ok");
  const overdue = queue.find((q) => q.id === "overdue_reminders")?.count ?? 0;
  const unsent = queue.find((q) => q.id === "unsent_confirmations")?.count ?? 0;
  const jobAgeMin = job ? (now.getTime() - job.at.getTime()) / 60_000 : null;
  const smtp = mailTransportName() === "smtp";

  const rows: { service: string; tone: Tone; status: string; affected: string; last: string; next: string; href?: string }[] = [
    { service: "Database", tone: db.ok ? "good" : "bad", status: db.ok ? "Healthy" : "Failing", affected: db.ok ? "—" : db.code, last: "just now", next: db.ok ? "—" : "Check DATABASE_URL and migrations" },
    {
      service: "Email delivery",
      tone: !smtp ? "warn" : failedSends > 0 ? "bad" : "good",
      status: !smtp ? "Not configured" : failedSends > 0 ? "Failures" : "Healthy",
      affected: `${sent} sent · ${failedSends} failed (24 h)`,
      last: "—",
      next: smtp ? (failedSends ? "Inspect failed sends" : "—") : "Set SMTP_URL; emails only reach the server log",
      href: "/admin/activity?view=bookings&result=failed",
    },
    {
      service: "Reminder job",
      tone: jobAgeMin === null ? "neutral" : jobAgeMin > 30 || overdue > 0 ? "warn" : "good",
      status: jobAgeMin === null ? "Unknown" : jobAgeMin > 30 ? "Stale" : overdue > 0 ? "Behind" : "Healthy",
      affected: `${overdue} overdue reminders · ${unsent} unsent confirmations`,
      last: job ? ago(job.at, now) : "never ran",
      next: jobAgeMin === null || jobAgeMin > 30 ? "Schedule /api/cron/reminders every 10–15 min with CRON_SECRET" : "—",
      href: "/admin/bookings?issue=overdue_reminder",
    },
    {
      service: "WhatsApp sender",
      tone: sender.mode === "cloud" ? "good" : sender.mode === "mock" ? "neutral" : "warn",
      status: sender.mode === "cloud" ? "Configured" : sender.mode === "mock" ? "Mock (test mode)" : "Setup required",
      affected: "Clinic queue messages",
      last: "—",
      next: sender.mode === "cloud" ? "—" : "Set WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID (docs/clinic-queue.md)",
      href: "/admin/queue",
    },
    {
      service: "Message scheduler",
      tone: scheduler.ok ? "good" : "warn",
      status: scheduler.ok ? "Healthy" : !scheduler.configured ? "Setup required" : scheduler.lastRun ? "Stale" : "Never ran",
      affected: "Turn alerts and follow-ups",
      last: scheduler.lastRun ? ago(scheduler.lastRun, now) : "never ran",
      next: scheduler.ok ? "—" : "Call /api/cron/messages every minute with CRON_SECRET",
      href: "/admin/queue",
    },
    {
      service: "Calendar and video integrations",
      tone: brokenLinks ? "warn" : unready.length === 3 ? "neutral" : "good",
      status: brokenLinks ? "Needs reconnecting" : unready.length === 3 ? "Not configured" : "Healthy",
      affected: `${linked} connected · ${brokenLinks} broken`,
      last: "—",
      next: unready.length ? `Not set up: ${unready.map((p) => p.name).join(", ")} (docs/integrations.md)` : "—",
    },
    { service: "Google sign-in", tone: googleConfigured() ? "good" : "bad", status: googleConfigured() ? "Configured" : "Not configured", affected: `${n("account.login", "failed")} failed sign-ins (24 h)`, last: "—", next: googleConfigured() ? "—" : "Required for admin sign-in", href: "/admin/activity?view=security" },
    { service: "Admin access", tone: adminEmails().size ? "good" : "bad", status: adminEmails().size ? "Configured" : "Missing", affected: `${adminEmails().size} admin address${adminEmails().size === 1 ? "" : "es"}`, last: "—", next: adminEmails().size ? "—" : "Set ADMIN_EMAILS" },
    { service: "Billing events", tone: "neutral", status: "Not connected", affected: "—", last: "—", next: "Choose a billing provider (stage 4)" },
    {
      service: "Online payments (Stripe, PayPal)",
      tone: payBroken || failedPay ? "warn" : payUnready.length === 2 ? "neutral" : "good",
      status: payBroken ? "Needs reconnecting" : failedPay ? "Checkouts failing" : payUnready.length === 2 ? "Not configured" : "Healthy",
      affected: `${payReady} taking payments · ${payWaiting} finishing sign-up · ${payBroken} broken · ${paidToday} paid, ${failedPay} failed (24 h)`,
      last: "—",
      next: payUnready.length ? `Not set up: ${payUnready.join(", ")} (docs/payments.md)` : "—",
    },
    {
      service: "AI features",
      tone: !aiReady() ? "neutral" : aiFailing || ai.day >= dailyLimit() ? "warn" : "good",
      status: !aiReady() ? "Not configured" : aiFailing ? "Failures" : ai.day >= dailyLimit() ? "Daily limit reached" : aiMocked() ? "Mock (test mode)" : "Healthy",
      affected: `${ai.day} of ${dailyLimit()} requests (24 h) · ${ai.month} this month, ${ai.input.toLocaleString("en")} tokens in, ${ai.output.toLocaleString("en")} out`,
      last: aiFailing ? `failed ${ago(aiFailure.at, now)}` : "—",
      next: !aiReady() ? "Set ANTHROPIC_API_KEY (docs/ai.md)" : aiFailing ? `Last error: ${aiFailure.reason ?? "unknown"} (docs/ai.md)` : "—",
    },
    {
      service: "Phone notifications",
      tone: !sealingConfigured() ? "neutral" : pushFailing ? "warn" : "good",
      status: !sealingConfigured() ? "Not configured" : pushFailing ? "Failures" : "Healthy",
      affected: `${devices} device${devices === 1 ? "" : "s"} signed up`,
      last: pushFailing ? `failed ${ago(pushFailure.at, now)}` : "—",
      next: !sealingConfigured() ? "Set INTEGRATIONS_KEY (docs/phone-app.md)" : pushFailing ? `Last error: ${pushFailure.reason ?? "unknown"} (docs/phone-app.md)` : "—",
    },
    { service: "API latency, error rates", tone: "neutral", status: "Unknown", affected: "—", last: "—", next: "No request metrics collected; see Vercel's dashboard" },
  ];
  const attention = rows.filter((r) => r.tone === "bad" || r.tone === "warn").length;

  return (
    <>
      <h1 className="mb-1 text-[34px] font-bold tracking-[-0.02em]">System health</h1>
      <p className="mb-5 flex flex-wrap items-center gap-2 text-muted">
        {attention === 1 ? "1 item needs" : `${attention} items need`} attention · <Freshness now={now} />
      </p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Reminders overdue" icon={CalendarClock} value={overdue} sub="Within 24 h of start, not sent" href="/admin/bookings?issue=overdue_reminder" />
        <Stat label="Email failures" icon={MailWarning} value={failedSends} sub="Last 24 hours" href="/admin/activity?view=bookings&result=failed" />
        <Stat label="Last reminder job" icon={Timer} value={job ? ago(job.at, now).replace(" ago", "") : "—"} sub={job ? "ago" : "Never ran (no record)"} />
        <Stat label="Unsent confirmations" icon={RefreshCw} value={unsent} sub="Online bookings, over 10 min old" href="/admin/bookings?issue=unsent_confirmation" />
      </div>
      <div className="mt-4">
        <Panel title="Service status" pad={false}>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead className="border-y border-line bg-canvas/60">
                <tr><th className={th}>Service</th><th className={th}>Status</th><th className={th}>Affected</th><th className={th}>Last check</th><th className={th}>Next step</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.service}>
                    <td className={`${td} font-bold`}>{r.href ? <Link href={r.href} className="hover:text-brand">{r.service}</Link> : r.service}</td>
                    <td className={td}><Pill tone={r.tone}>{r.status}</Pill></td>
                    <td className={`${td} font-mono text-[13px]`}>{r.affected}</td>
                    <td className={`${td} text-muted`}>{r.last}</td>
                    <td className={td}>{r.next}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-5 py-3 text-[13px] text-muted">Missing monitoring data shows as Unknown, never as healthy.</p>
        </Panel>
      </div>
    </>
  );
}

export default function HealthPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Health />
    </Suspense>
  );
}
