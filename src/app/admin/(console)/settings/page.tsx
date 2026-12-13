import { Suspense } from "react";
import Link from "next/link";
import { eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { users, platformStaff } from "@/db/schema";
import { ROLE_LABELS } from "@/lib/staff-roles";
import { requireStaff, adminEmails } from "@/server/staff";
import { networkSettings } from "@/server/admin/networks";
import { PageSkeleton } from "@/components/page-header";
import { Panel, Pill, utcDay } from "../ui";
import { StaffForm, NetworkForm } from "./forms";

export const metadata = { title: "Admin settings" };
async function Settings() {
  await requireStaff("settings.manage", "admin.settings");
  const owners = adminEmails();
  const [staff, settings] = await Promise.all([
    db
      .select({ email: users.email, role: platformStaff.role, at: platformStaff.grantedAt })
      .from(platformStaff)
      .innerJoin(users, eq(users.id, platformStaff.userId))
      .where(isNull(platformStaff.revokedAt))
      .orderBy(users.email),
    networkSettings(),
  ]);
  return (
    <>
      <h1 className="text-[34px] font-bold tracking-tight">Settings</h1>
      <p className="mb-5 text-muted">
        Manage platform staff and network monitoring. Workspace teams are managed in the customer app.
      </p>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Staff access">
          <p className="mb-4 text-sm text-muted">
            Use an existing Google-verified CalBuz account. Changes appear in the staff audit. Platform owners are
            protected.
          </p>
          <StaffForm />
        </Panel>
        <Panel
          title="Shared IP monitoring"
          action={
            <Link className="text-sm font-bold text-brand" href="/admin/networks">
              View matches →
            </Link>
          }
        >
          <p className="mb-4 text-sm text-muted">
            Set the number of distinct accounts that triggers a match. Only successful sign-ins count.
          </p>
          <NetworkForm days={settings.retentionDays} threshold={settings.sharedThreshold} />
        </Panel>
      </div>
      <Panel
        title="Active platform staff"
        className="mt-5"
        action={
          <Link href="/admin/activity?view=staff" className="text-sm font-bold text-brand">
            Staff audit →
          </Link>
        }
      >
        <ul className="divide-y divide-line">
          {[...owners].map((email) => (
            <li key={email} className="flex flex-wrap justify-between gap-2 py-3">
              <span className="break-all">{email}</span>
              <Pill tone="info">Platform owner · configured</Pill>
            </li>
          ))}
          {staff
            .filter((s) => !owners.has(s.email))
            .map((s) => (
              <li key={s.email} className="flex flex-wrap justify-between gap-2 py-3">
                <span className="break-all">{s.email}</span>
                <span className="text-sm text-muted">
                  {ROLE_LABELS[s.role]} · {utcDay(s.at)}
                </span>
              </li>
            ))}
        </ul>
      </Panel>
    </>
  );
}
export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings />
    </Suspense>
  );
}
