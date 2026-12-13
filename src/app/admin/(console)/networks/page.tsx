import { Suspense } from "react";
import Link from "next/link";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireStaff } from "@/server/staff";
import { networkReport } from "@/server/admin/networks";
import { PageSkeleton } from "@/components/page-header";
import { Panel, Empty, Pill, utc, th, td } from "../ui";
export const metadata = { title: "Shared IPs" };

async function Networks({ searchParams }: PageProps<"/admin/networks">) {
  await requireStaff("networks.view", "admin.networks");
  const sp = await searchParams;
  const id = sp.user ? z.uuid().safeParse(sp.user).data : undefined;
  if (sp.user && !id) notFound();
  const user = id ? await db.query.users.findFirst({ where: eq(users.id, id), columns: { email: true } }) : null;
  if (id && !user) notFound();
  const page = z.coerce.number().int().min(0).max(10000).catch(0).parse(sp.page);
  const { rows, more, retentionDays, sharedThreshold } = await networkReport(page, id);
  const url = (n: number) => `/admin/networks?page=${n}${id ? "&user=" + id : ""}`;
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[34px] font-bold tracking-tight">{user ? "Sign-in IPs" : "Shared IPs"}</h1>
        <Link className="btn-secondary btn-sm" href={user ? "/admin/networks" : "/admin/settings"}>
          {user ? "All shared IPs" : "Monitoring settings"}
        </Link>
      </div>
      <p className="mb-4 break-words text-muted">
        {user ? user.email : `Addresses used by at least ${sharedThreshold} distinct accounts`} · Last {retentionDays}{" "}
        days · UTC
      </p>
      <p className="mb-5 rounded-2xl bg-tint p-4 text-sm">
        People at the same office, on mobile networks or using a VPN can share an IP address. Review the accounts before
        taking action. No accounts are blocked automatically.
      </p>
      <Panel title={user ? "Successful sign-ins" : "Accounts by address"} pad={false}>
        {!rows.length ? (
          <Empty>
            No matching sign-in records. Tracking starts with the first successful sign-in after this update.
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[660px] w-full">
              <thead>
                <tr>
                  <th className={th}>IP address</th>
                  <th className={th}>Accounts</th>
                  <th className={th}>Account email</th>
                  <th className={th}>Last sign-in here</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => (
                  <tr key={row.ip}>
                    <td className={td}>
                      <code>{row.ip}</code>
                    </td>
                    <td className={td}>
                      <Pill tone={row.accounts >= sharedThreshold ? "warn" : "neutral"}>{row.accounts}</Pill>
                    </td>
                    <td className={td}>
                      {row.members.map((u) => (
                        <Link
                          key={u.id}
                          className="block whitespace-nowrap py-1 font-semibold text-brand"
                          href={`/admin/customers/users/${u.id}`}
                        >
                          {u.email}
                        </Link>
                      ))}
                      {row.accounts > 20 && (
                        <span className="text-xs text-muted">Showing the 20 most recent accounts</span>
                      )}
                    </td>
                    <td className={td}>
                      {row.members.map((u) => (
                        <p key={u.id} className="whitespace-nowrap py-1">
                          {utc(u.last_seen)}
                        </p>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <div className="mt-4 flex gap-4 font-bold text-brand">
        {page > 0 && <Link href={url(page - 1)}>← Previous</Link>}
        {more && <Link href={url(page + 1)}>Next →</Link>}
      </div>
    </>
  );
}
export default function Page(props: PageProps<"/admin/networks">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Networks {...props} />
    </Suspense>
  );
}
