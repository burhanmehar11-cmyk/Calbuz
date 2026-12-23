import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, CheckCircle2, CircleDashed, ExternalLink, ShieldCheck } from "lucide-react";
import { BusinessAvatar } from "@/components/business-header";
import { PageSkeleton } from "@/components/page-header";
import { Tabs } from "@/components/tabs";
import { maskEmail, shortId } from "@/lib/mask";
import { formatMoney } from "@/lib/money";
import { roleCan } from "@/lib/staff-roles";
import { decodeCursor, listBookings, listEvents, workspaceDetail } from "@/server/admin/queries";
import { mailTransportName } from "@/server/email";
import { appUrl } from "@/server/messages";
import { requireStaff } from "@/server/staff";
import { ActivityTable } from "../../activity-table";
import { KV, Mono, NextPage, Panel, Pill, ago, localTime, td, th, utc, utcDay } from "../../ui";
import { connectionsFor } from "@/server/integrations/sync";
import { calendarProvider, enabledConnections, onTrial, STAFF_LIMIT, staffLimit } from "@/lib/access";
import { PLAN_NAME } from "@/server/billing/paddle";
import { PlanEditor } from "../../plans/editor";
import { NoteForm, AccessForm, StaffLimitForm } from "../forms";

export const metadata: Metadata = { title: "Workspace" };

const TABS = [
  ["summary", "Summary"],
  ["members", "Members"],
  ["plan", "Plan & usage"],
  ["billing", "Billing"],
  ["scheduling", "Scheduling"],
  ["activity", "Activity & support"],
] as const;
type Tab = (typeof TABS)[number][0];

type Params = Promise<{ id: string }>;
type SP = Promise<Record<string, string | string[] | undefined>>;

function Step({ done, label, detail }: { done: boolean; label: string; detail?: string }) {
  return (
    <li className="flex items-start gap-2.5 py-1.5">
      {done ? <CheckCircle2 size={18} className="mt-0.5 text-success" aria-label="Done" /> : <CircleDashed size={18} className="mt-0.5 text-muted" aria-label="Not yet" />}
      <div>
        <p className={done ? "font-bold" : "font-bold text-muted"}>{label}</p>
        {detail ? <p className="text-[13px] text-muted">{detail}</p> : null}
      </div>
    </li>
  );
}

async function Workspace({ params, searchParams }: { params: Params; searchParams: SP }) {
  const ctx = await requireStaff("customers.view", "admin.workspace");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sp = await searchParams;
  const tab: Tab = TABS.some(([t]) => t === sp.tab) ? (sp.tab as Tab) : "summary";
  const data = await workspaceDetail(id);
  if (!data) notFound();
  const { business, owner, people, services, statusCounts, firsts, hasHours, notes } = data;
  const role = ctx.staff.role;
  const connections = tab === "summary" ? enabledConnections(business, await connectionsFor(id)) : [];
  const calendar = connections.filter(c => c.status === "active" && calendarProvider(c.provider));
  const liveServices = services.filter((s) => s.active).length;
  const total = Object.values(statusCounts).reduce<number>((a, b) => a + (b ?? 0), 0);
  const pending = statusCounts.pending_approval ?? 0;

  const issues: string[] = [];
  if (liveServices === 0) issues.push("No live service: the booking page offers nothing to book.");
  if (!hasHours) issues.push("No opening hours set.");
  if (mailTransportName() === "log") issues.push("Platform email isn't configured, so confirmations aren't delivered.");

  const tabs = TABS.filter(([t]) => t !== "billing" || roleCan(role, "billing.view")).map(([t, label]) => ({
    href: `/admin/customers/${id}?tab=${t}`,
    label,
    active: t === tab,
  }));

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-1 text-[14px] text-muted">
        <Link href="/admin/customers" className="hover:text-ink">Customers</Link> / <Link href="/admin/customers?tab=workspaces" className="hover:text-ink">Workspaces</Link> /{" "}
        <Mono title={business.id}>{shortId(business.id)}</Mono>
      </nav>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-[34px] font-bold tracking-[-0.02em]">{business.name}</h1>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/bookings?workspace=${business.id}`} className="btn-secondary btn-sm">Bookings</Link>
          <Link href={`/admin/activity?workspace=${business.id}`} className="btn-secondary btn-sm">Activity</Link>
          {!business.suspendedAt && <a href={appUrl(`/${business.slug}`)} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">
            Booking page <ExternalLink size={14} aria-hidden />
          </a>}
        </div>
      </div>
      {business.suspendedAt && <p role="status" className="mb-3 rounded-xl bg-alert/10 p-4 font-bold text-alert">Workspace suspended since {utc(business.suspendedAt)}. Public booking and owner access are disabled.</p>}
      {roleCan(role, "customers.suspend") && <AccessForm key={String(!!business.suspendedAt)} id={id} slug={business.slug} suspended={!!business.suspendedAt} />}
      <Tabs label="Workspace sections" tabs={tabs} />

      {tab === "summary" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel>
            <div className="flex items-center gap-3 border-b border-line pb-4 pt-5">
              <BusinessAvatar name={business.name} logoId={business.logoId} size={52} />
              <div>
                <p className="text-lg font-bold">{business.name}</p>
                <p className="font-mono text-[13px] text-muted">
                  {shortId(business.id)} · created {utcDay(business.createdAt)}
                </p>
              </div>
            </div>
            <KV
              rows={[
                ["Booking link", <Mono key="l">/{business.slug}</Mono>],
                ["Owner", owner ? (roleCan(role, "customers.reveal") ? <Link key="o" className="text-brand" href={`/admin/customers/users/${owner.id}`}>{owner.email}</Link> : <Mono key="o">{maskEmail(owner.email)}</Mono>) : "—"],
                ["Signup source", owner?.signupSource ?? "Unknown"],
                ["Access", <Link key="plan" className="font-bold text-brand" href={`/admin/customers/${id}?tab=plan`}>{onTrial(business)?"Pro trial":PLAN_NAME[business.plan]} →</Link>],
                ["Owner sign-in", owner?.googleId ? <Pill key="g" tone="good">Google-verified</Pill> : <Pill key="g" tone="neutral">Password</Pill>],
                ["Country · zone", `${business.country} · ${business.timezone}`],
                ["Last booking", firsts.lastBookingAt ? `${utc(firsts.lastBookingAt)} UTC` : "never"],
                ["Bookings · 7 days", <Mono key="b">{firsts.last7d}</Mono>],
                ["Calendar", calendar.length ? calendar.map(c=>c.provider).join(", ") : "No active connection"],
              ]}
            />
            {issues.length ? (
              <div className="mt-4 rounded-[14px] bg-accent/15 p-4">
                <p className="flex items-center gap-2 font-bold"><AlertTriangle size={16} aria-hidden /> Open issues</p>
                <ul className="mt-1 list-disc pl-6 text-[14px]">
                  {issues.map((i) => <li key={i}>{i}</li>)}
                </ul>
              </div>
            ) : null}
          </Panel>
          <Panel title="Activation">
            <ol>
              <Step done label="Account created" detail={owner ? utc(owner.createdAt) + " UTC" : undefined} />
              <Step done label="Workspace created" detail={`${utc(business.createdAt)} UTC`} />
              <Step done={hasHours} label="Opening hours set" />
              <Step done={liveServices > 0} label={business.suspendedAt ? "Services configured (page offline)" : "A service is live"} detail={`${liveServices} of ${services.length} services on`} />
              <Step done={!!business.whatsappNumber} label="WhatsApp number added" />
              <Step done={!!firsts.firstOnlineAt} label="First online booking" detail={firsts.firstOnlineAt ? `${utc(firsts.firstOnlineAt)} UTC` : "Waiting for a client to book"} />
            </ol>
            <p className="mt-3 border-t border-line pt-3 text-[14px]">
              <span className="font-bold">Safe next step: </span>
              {business.suspendedAt ? "Review the suspension note before restoring access." : liveServices === 0
                ? "Suggest the owner turns on a service."
                : !firsts.firstOnlineAt
                  ? "Suggest the owner shares their booking link."
                  : pending > 0
                    ? `${pending} request${pending === 1 ? "" : "s"} await the owner's approval.`
                    : "No action needed."}
            </p>
          </Panel>
        </div>
      ) : null}

      {tab === "members" ? (
        <Panel title="Members" pad={false}>
          <table className="w-full">
            <thead className="border-y border-line bg-canvas/60">
              <tr><th className={th}>Person</th><th className={th}>Role</th><th className={th}>Sign-in</th><th className={th}>Status</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {owner ? (
                <tr>
                  <td className={td}><Link href={`/admin/customers/users/${owner.id}`} className="font-bold hover:text-brand">{owner.name}</Link></td>
                  <td className={td}>Owner</td>
                  <td className={td}>{owner.googleId ? "Google" : "Password"}</td>
                  <td className={td}><Pill tone="good">Active</Pill></td>
                </tr>
              ) : null}
              {people.map((p) => (
                <tr key={p.id}>
                  <td className={td}>{p.name} <Mono>{shortId(p.id)}</Mono></td>
                  <td className={td}>Bookable staff</td>
                  <td className={`${td} text-muted`}>No sign-in</td>
                  <td className={td}>{p.active ? <Pill tone="good">Active</Pill> : <Pill tone="neutral">Off</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-5 py-3 text-[13px] text-muted">
            Staff here are bookable people without their own login, so there are no seats or invitations yet. One owner per workspace.
          </p>
        </Panel>
      ) : null}

      {tab === "plan" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Plan">
            <KV rows={[
              ["Current access",onTrial(business)?"Pro trial":PLAN_NAME[business.plan]],
              ["Trial ends",business.trialEndsAt ? utc(business.trialEndsAt) + " UTC" : "No trial"],
              ["Brand of", business.brandOf ? <Link key="b" href={`/admin/customers/${business.brandOf}`} className="font-bold text-brand">Main workspace</Link> : "Main workspace"],
              ["Active staff limit", String(staffLimit(business))],
            ]}/>
            {roleCan(role,"plans.edit") && (business.paddleSubscriptionId && business.subscriptionStatus !== "canceled"
              ? <p className="mt-4 text-sm text-muted">Paddle manages this subscription. Use Paddle for subscription changes.</p>
              : <PlanEditor id={business.id} previous={onTrial(business)?"trial":business.plan}/>)}
            {roleCan(role,"plans.edit") ? <StaffLimitForm id={business.id} limit={business.staffLimit} standard={STAFF_LIMIT} /> : null}
          </Panel>
          <Panel title="Usage">
            <KV
              rows={[
                ["Services (live / all)", <Mono key="s">{liveServices} / {services.length}</Mono>],
                ["Bookable staff", <Mono key="t">{people.filter((p) => p.active).length}</Mono>],
                ["Bookings this month (UTC)", <Mono key="m">{firsts.thisMonth}</Mono>],
                ["Bookings, all time", <Mono key="a">{total}</Mono>],
              ]}
            />
          </Panel>
        </div>
      ) : null}

      {tab === "billing" && roleCan(role, "billing.view") ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="CalBuz subscription">
            <KV rows={[
              ["Plan", onTrial(business)?"Pro trial":PLAN_NAME[business.plan]],
              ["Paddle status",business.subscriptionStatus ?? "No subscription"],
              ["Billing interval",business.billingInterval ?? "—"],
              ["Period ends",utcDay(business.currentPeriodEnd)],
            ]}/>
          </Panel>
          <Panel title="Host payments">
            <KV rows={[["Recorded by the host, all time", <Mono key="h">{formatMoney(firsts.hostPaid, business.currency)}</Mono>]]} />
            <p className="mt-3 text-[13px] text-muted">Money the workspace&rsquo;s clients paid the host (marked by hand in CalBuz). It is the host&rsquo;s revenue, not CalBuz&rsquo;s.</p>
          </Panel>
        </div>
      ) : null}

      {tab === "scheduling" ? <Scheduling id={id} data={data} cursor={decodeCursor(sp.cursor)} /> : null}

      {tab === "activity" ? (
        <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
          {roleCan(role, "activity.view") ? <WorkspaceActivity id={id} contacts={roleCan(role,"customers.reveal")} /> : <Panel title="Activity"><p className="text-sm text-muted">Your role can&rsquo;t view activity.</p></Panel>}
          <Panel title="Support notes">
            {roleCan(role, "notes.write") ? <NoteForm businessId={id} /> : null}
            <ul className="mt-4 space-y-3">
              {notes.length === 0 ? <li className="text-sm text-muted">No notes yet.</li> : null}
              {notes.map((n) => (
                <li key={n.id} className="rounded-[12px] border border-line p-3">
                  <p className="whitespace-pre-wrap text-[14px]">{n.body}</p>
                  <p className="mt-1 text-[12px] text-muted">{n.author ?? "Staff"} · <Mono>{utc(n.createdAt)} UTC</Mono></p>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      ) : null}

      <p className="mt-5 flex items-center gap-2 text-[13px] text-muted">
        <ShieldCheck size={15} aria-hidden /> Booking clients’ contact details and answers stay private.
      </p>
    </>
  );
}

async function Scheduling({ id, data, cursor }: { id: string; data: NonNullable<Awaited<ReturnType<typeof workspaceDetail>>>; cursor: ReturnType<typeof decodeCursor> }) {
  const connections = enabledConnections(data.business, await connectionsFor(id));
  const { rows, next } = await listBookings({ businessId: id, basis: "created", cursor });
  const tz = data.business.timezone;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Bookings by status">
          <KV rows={(["confirmed", "pending_approval", "cancelled"] as const).map((s) => [s.replace("_", " "), <Mono key={s}>{data.statusCounts[s] ?? 0}</Mono>])} />
        </Panel>
        <Panel title="Calendar and video">
          {connections.length ? <ul>{connections.map(c=><li key={c.id} className="capitalize">{c.provider} · {c.status}</li>)}</ul> : <p className="text-muted">No integrations in use.</p>}
        </Panel>
        <Panel title="Reminders">
          <KV rows={[["Email delivery", mailTransportName() === "smtp" ? <Pill key="e" tone="good">SMTP</Pill> : <Pill key="e" tone="warn">Log only</Pill>], ["WhatsApp", "Click-to-send links"]]} />
        </Panel>
      </div>
      <Panel title="Services" pad={false}>
        <div className="relative overflow-x-auto">
        <table className="w-full">
          <thead className="border-y border-line bg-canvas/60">
            <tr><th className={th}>Service</th><th className={th}>Type</th><th className={th}>Length</th><th className={th}>Approval</th><th className={th}>Status</th><th className={th}><span className="sr-only">Check</span></th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.services.map((s) => (
              <tr key={s.id}>
                <td className={`${td} font-bold`}>{s.name}</td>
                <td className={td}>{s.kind.replace(/_/g, " ")}</td>
                <td className={td}><Mono>{s.durationMinutes} min</Mono></td>
                <td className={td}>{s.requiresApproval ? "Required" : "—"}</td>
                <td className={td}>{s.active ? <Pill tone="good">Live</Pill> : <Pill tone="neutral">Off</Pill>}</td>
                <td className={`${td} text-right`}>
                  <Link href={`/admin/bookings/slot-check?workspace=${id}&service=${s.id}`} className="text-sm font-bold text-brand">Check a slot</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </Panel>
      <Panel title="Recent bookings" pad={false}>
        <div className="relative overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead className="border-y border-line bg-canvas/60">
            <tr><th className={th}>Booking</th><th className={th}>Starts · local</th><th className={th}>Status</th><th className={th}>Source</th><th className={th}>Created · UTC</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((b) => (
              <tr key={b.id} className="hover:bg-canvas/60">
                <td className={td}><Link href={`/admin/bookings/${b.id}`} className="font-bold hover:text-brand">#{b.code}</Link> <span className="text-muted">{b.serviceName}</span></td>
                <td className={td}><Mono>{localTime(b.startAt, tz)}</Mono></td>
                <td className={td}><Pill tone={b.status === "confirmed" ? "good" : b.status === "cancelled" ? "neutral" : "warn"}>{b.status.replace("_", " ")}</Pill></td>
                <td className={td}>{b.source.replace("_", " ")}</td>
                <td className={td}><Mono>{utc(b.createdAt)}</Mono> <span className="text-[12px] text-muted">{ago(b.createdAt)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <NextPage href={next ? `/admin/customers/${id}?tab=scheduling&cursor=${next}` : null} />
      </Panel>
    </div>
  );
}

async function WorkspaceActivity({ id, contacts }: { id: string; contacts: boolean }) {
  const { rows, next } = await listEvents({ businessId: id, limit: 15 });
  return (
    <Panel title="Activity" pad={false} action={<Link href={`/admin/activity?workspace=${id}`} className="text-sm font-bold text-brand">All →</Link>}>
      <ActivityTable rows={rows} contacts={contacts} showWorkspace={false} />
      <NextPage href={next ? `/admin/activity?workspace=${id}&cursor=${next}` : null} />
    </Panel>
  );
}

export default function WorkspacePage(props: { params: Params; searchParams: SP }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Workspace params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
