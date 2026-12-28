import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageSkeleton } from "@/components/page-header";
import { maskEmail, shortId } from "@/lib/mask";
import { ROLE_LABELS, roleCan } from "@/lib/staff-roles";
import { listEvents, userDetail } from "@/server/admin/queries";
import { requireStaff } from "@/server/staff";
import { ActivityTable } from "../../../activity-table";
import { CustomerEmailForm } from "../../email-form";
import { KV, Mono, Panel, Pill, utc, utcDay } from "../../../ui";


export const metadata: Metadata = { title: "User" };

type Params = Promise<{ id: string }>;

async function UserPage({ params }: { params: Params }) {
  const ctx = await requireStaff("customers.view", "admin.user");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await userDetail(id);
  if (!data) notFound();
  const { user, owned, staffRole } = data;
  const events = roleCan(ctx.staff.role, "activity.view") ? await listEvents({ q: user.id, limit: 15 }) : null;

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-1 text-[14px] text-muted">
        <Link href="/admin/customers?tab=users" className="hover:text-ink">Customers</Link> / Users / <Mono title={user.id}>{shortId(user.id)}</Mono>
      </nav>
      <h1 className="mb-5 text-[34px] font-bold tracking-[-0.02em]">{user.name}</h1>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Account">
          <KV
            rows={[
              ["User ID", <Mono key="i">{user.id}</Mono>],
              ["Email", roleCan(ctx.staff.role, "customers.reveal") ? <Mono key="e">{user.email}</Mono> : <Mono key="e">{maskEmail(user.email)}</Mono>],
              ["Signup source",user.signupSource ?? "Unknown"],
              ...(roleCan(ctx.staff.role,"networks.view") ? [["Networks",<Link key="n" href={`/admin/networks?user=${user.id}`} className="font-bold text-brand">View sign-in IPs →</Link>] as [string, React.ReactNode]] : []),
              ["Verification", user.googleId ? <Pill key="v" tone="good">Google-verified email</Pill> : user.emailConfirmedAt ? <Pill key="v" tone="good">Password, email confirmed</Pill> : <Pill key="v" tone="neutral">Password, email not verified</Pill>],
              ["Joined", `${utc(user.createdAt)} UTC`],
              ["CalBuz staff", staffRole ? <Pill key="s" tone="info">{ROLE_LABELS[staffRole]}</Pill> : "No"],
            ]}
          />
        </Panel>
        <Panel title="Workspaces owned">
          {owned.length === 0 ? <p className="text-sm text-muted">None yet: onboarding not finished.</p> : null}
          <ul className="divide-y divide-line">
            {owned.map((w) => (
              <li key={w.id} className="flex items-center justify-between py-2.5">
                <Link href={`/admin/customers/${w.id}`} className="font-bold hover:text-brand">{w.name}</Link>
                <span className="font-mono text-[13px] text-muted">/{w.slug} · {utcDay(w.createdAt)}</span>
                {roleCan(ctx.staff.role,"plans.edit") && <Link className="font-semibold text-brand" href={`/admin/customers/${w.id}?tab=plan`}>Edit plan</Link>}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      {roleCan(ctx.staff.role, "support.reply") ? (
        <div className="mt-4">
          <Panel title="Email this customer">
            <CustomerEmailForm
              userId={user.id}
              to={roleCan(ctx.staff.role, "customers.reveal") ? user.email : maskEmail(user.email)}
            />
          </Panel>
        </div>
      ) : null}
      {events ? (
        <div className="mt-4">
          <Panel title="Activity by or about this user" pad={false}>
            <ActivityTable rows={events.rows} contacts={roleCan(ctx.staff.role,"customers.reveal")} />
          </Panel>
        </div>
      ) : null}
    </>
  );
}

export default function Page(props: { params: Params }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <UserPage params={props.params} />
    </Suspense>
  );
}
