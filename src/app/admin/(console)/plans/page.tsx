import { Suspense } from "react";
import Link from "next/link";
import { PageSkeleton } from "@/components/page-header";
import { onTrial } from "@/lib/access";
import { PLAN_NAME } from "@/server/billing/paddle";
import { livePlans } from "@/server/site-content";
import { requireStaff } from "@/server/staff";
import { listWorkspaces, decodeCursor, accessCounts } from "@/server/admin/queries";
import { Empty, Panel, Pill, NextPage, Stat, td, th, utcDay } from "../ui";
import { PlanEditor } from "./editor";
import { searchPlans } from "./search";

export const metadata = { title: "Plans & access" };
async function Plans({ searchParams }: PageProps<"/admin/plans">) {
  await requireStaff("plans.edit", "admin.plans");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 120) : "";
  const filter =
    typeof sp.filter === "string" && ["free", "starter", "business", "trial"].includes(sp.filter) ? sp.filter : "";
  const url = (f: string, cursor?: string) =>
    "/admin/plans?" + new URLSearchParams({ q, filter: f, ...(cursor ? { cursor } : {}) });
  const [counts, { rows, next }] = await Promise.all([
    accessCounts(),
    listWorkspaces({ q, filter, cursor: decodeCursor(sp.cursor) }),
  ]);
  return (
    <>
      <h1 className="text-[34px] font-bold tracking-tight">Plans & access</h1>
      <p className="mb-5 text-muted">Current workspace access, including manual grants. Open a plan below to filter.</p>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {(["free", "trial", "starter", "business"] as const).map((id) => (
          <Stat
            key={id}
            label={id === "trial" ? "Pro trials" : PLAN_NAME[id]}
            value={counts[id]}
            sub={id === "trial" ? "Active now" : "Workspaces"}
            href={url(id)}
          />
        ))}
      </div>
      <div className="my-5 flex flex-wrap items-center gap-3">
        <form className="flex w-full max-w-md gap-2" action={searchPlans}>
          <input type="hidden" name="filter" value={filter} />
          <input
            className="field"
            name="q"
            aria-label="Find workspace"
            defaultValue={q}
            placeholder="Workspace, link, ID or exact email"
          />
          <button className="btn-secondary btn-sm">Search</button>
        </form>
        {filter && (
          <Pill tone="info">{filter === "trial" ? "Pro trial" : PLAN_NAME[filter as keyof typeof PLAN_NAME]}</Pill>
        )}
        {(filter || q || sp.notice) && (
          <Link className="text-sm font-bold text-brand" href="/admin/plans">
            Clear filters
          </Link>
        )}
      </div>
      {sp.notice === "missing" && (
        <p role="status" className="mb-4 text-alert">
          No workspace matched that email.
        </p>
      )}
      <Panel title="Workspace access" pad={false}>
        {!rows.length ? (
          <Empty>No matching workspaces.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px]">
              <thead>
                <tr>
                  {["Workspace", "Owner", "Access", "Billing", "Manage"].map((t) => (
                    <th className={th} key={t}>
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((w) => {
                  const trial = onTrial(w);
                  const managed = w.paddleSubscriptionId && w.subscriptionStatus !== "canceled";
                  return (
                    <tr key={w.id}>
                      <td className={td}>
                        <Link className="font-bold hover:text-brand" href={`/admin/customers/${w.id}?tab=plan`}>
                          {w.name}
                        </Link>
                        <p className="text-xs text-muted">/{w.slug}</p>
                      </td>
                      <td className={td}>{w.ownerEmail}</td>
                      <td className={td}>
                        {trial ? (
                          <>
                            <Pill tone="info">Pro trial</Pill>
                            <p className="mt-1 text-xs">Ends {utcDay(w.trialEndsAt)}</p>
                          </>
                        ) : (
                          PLAN_NAME[w.plan]
                        )}
                      </td>
                      <td className={td}>
                        {managed
                          ? `Paddle · ${w.subscriptionStatus ?? "linked"}`
                          : w.plan === "free"
                            ? "No charge"
                            : "Manual"}
                      </td>
                      <td className={td}>
                        {managed ? (
                          <Link href={`/admin/customers/${w.id}?tab=billing`} className="font-semibold text-brand">
                            View billing
                          </Link>
                        ) : (
                          <details>
                            <summary className="cursor-pointer font-bold text-brand">Edit plan</summary>
                            <div className="max-w-sm min-w-56">
                              <PlanEditor id={w.id} previous={trial ? "trial" : w.plan} />
                            </div>
                          </details>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <NextPage href={next ? url(filter, next) : null} />
      </Panel>
      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        {livePlans().map((p) => (
          <Panel key={p.name} title={p.name}>
            <p className="mb-3 text-sm text-muted">{p.monthly ? `$${p.monthly} per month` : "Free forever"}</p>
            <ul className="list-inside list-disc space-y-1 text-sm">
              {p.points.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </Panel>
        ))}
      </div>
    </>
  );
}
export default function Page(props: PageProps<"/admin/plans">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Plans {...props} />
    </Suspense>
  );
}
