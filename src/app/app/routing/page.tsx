import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import { hasPro } from "@/lib/access";
import { formatDate } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { listRoutingForms } from "@/server/routing";
import { NewRoutingForm } from "./new-form";

export const metadata: Metadata = { title: "Routing forms" };

async function Forms() {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return <PlanLock feature="Routing forms" />;
  const list = await listRoutingForms(business.id);
  return (
    <div className="space-y-5">
      <details className="card group p-5" open={list.length === 0}>
        <summary className="flex cursor-pointer list-none items-center justify-between font-bold">
          New routing form
          <span className="text-sm font-semibold text-brand group-open:hidden">Create</span>
        </summary>
        <div className="mt-4">
          <NewRoutingForm />
        </div>
      </details>
      {list.length ? (
        <ul className="card divide-y divide-line" data-testid="routing-list">
          {list.map(({ form, submissions, last }) => (
            <li key={form.id}>
              <Link href={`/app/routing/${form.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-canvas">
                <span>
                  <span className="block font-semibold">{form.title}</span>
                  <span className="text-sm text-muted">
                    /{business.slug}/r/{form.slug} · {submissions} {submissions === 1 ? "response" : "responses"}
                    {last ? ` · last ${formatDate(last, business.timezone)}` : ""}
                  </span>
                </span>
                <span className={`badge ${form.active ? "bg-tint text-brand" : "bg-line/60 text-muted"}`}>{form.active ? "Live" : "Paused"}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export default function RoutingPage() {
  return (
    <>
      <PageHeader
        title="Routing forms"
        subtitle="Ask a few questions first, then send each person to the right service, teammate or page."
      />
      <Suspense fallback={<PageSkeleton />}>
        <Forms />
      </Suspense>
    </>
  );
}
