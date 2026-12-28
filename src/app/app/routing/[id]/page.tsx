import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { ConfirmButton } from "@/components/confirm-button";
import { CopyButton } from "@/components/copy-button";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import { hasPro, hasTeam } from "@/lib/access";
import { formatDate, formatTime } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { clientUrl } from "@/server/messages";
import { getRoutingForm, recentSubmissions, routingTargets } from "@/server/routing";
import { deleteRoutingForm } from "../actions";
import { RoutingEditor } from "./editor";

export const metadata: Metadata = { title: "Routing form" };

async function Form({ params }: { params: PageProps<"/app/routing/[id]">["params"] }) {
  const { id } = await params;
  const { business } = await requireBusiness();
  const form = await getRoutingForm(business.id, id);
  if (!form) notFound();
  if (!hasPro(business)) return <PlanLock feature="Routing forms" />;
  const [targets, responses] = await Promise.all([routingTargets(business.id), recentSubmissions(form.id)]);
  const url = clientUrl(business, `/${business.slug}/r/${form.slug}`);
  const tz = business.timezone;
  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center gap-3 p-4">
        <code className="min-w-0 flex-1 truncate text-sm" data-testid="routing-url">{url}</code>
        <CopyButton text={url} />
        <a href={`/${business.slug}/r/${form.slug}`} target="_blank" rel="noopener" className="btn-secondary btn-sm">
          <ExternalLink size={15} /> Open
        </a>
      </div>
      <RoutingEditor
        id={form.id}
        title={form.title}
        slug={form.slug}
        intro={form.intro ?? ""}
        active={form.active}
        spec={{ questions: form.questions, rules: form.rules, fallback: form.fallback }}
        services={targets.services.filter((s) => s.active).map((s) => ({ id: s.id, name: s.name }))}
        // Clients choose a person only on Team, so only Team routes to one.
        staff={hasTeam(business) ? targets.staff.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name })) : []}
        linkBase={`/${business.slug}/r/`}
      />
      <section className="card p-5" data-testid="routing-responses">
        <h2 className="font-bold">Responses</h2>
        {responses.length === 0 ? (
          <p className="mt-1 text-sm text-muted">No one has filled this in yet. Share the link above, or add it to your website.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-muted">
                <tr className="border-b border-line">
                  <th className="py-2 pr-4 font-semibold">When</th>
                  {form.questions.map((q) => (
                    <th key={q.id} className="py-2 pr-4 font-semibold">{q.label}</th>
                  ))}
                  <th className="py-2 font-semibold">Sent to</th>
                </tr>
              </thead>
              <tbody>
                {responses.map((r) => (
                  <tr key={r.id} className="border-b border-line/60 align-top">
                    <td className="whitespace-nowrap py-2 pr-4 text-muted">
                      {formatDate(r.createdAt, tz)} {formatTime(r.createdAt, tz)}
                    </td>
                    {form.questions.map((q) => (
                      <td key={q.id} className="max-w-56 py-2 pr-4 break-words">{r.answers[q.id] ?? ""}</td>
                    ))}
                    <td className="py-2 font-semibold">{r.destination}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <form action={deleteRoutingForm.bind(null, form.id)}>
        <ConfirmButton message="Delete this form and its responses?" className="btn-danger btn-sm">
          Delete form
        </ConfirmButton>
      </form>
    </div>
  );
}

export default function RoutingFormPage(props: PageProps<"/app/routing/[id]">) {
  return (
    <>
      <PageHeader
        title="Routing form"
        actions={
          <Link href="/app/routing" className="btn-ghost btn-sm">
            <ArrowLeft size={16} /> All forms
          </Link>
        }
      />
      <Suspense fallback={<PageSkeleton />}>
        <Form params={props.params} />
      </Suspense>
    </>
  );
}
