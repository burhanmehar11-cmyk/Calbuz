import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { ExternalLink, Link2, Pencil, Plus } from "lucide-react";
import { db } from "@/db";
import { services, singleUseLinks } from "@/db/schema";
import { CopyButton } from "@/components/copy-button";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { formatMoney } from "@/lib/money";
import { requireBusiness } from "@/server/auth";
import { appUrl, loadTemplates, messageLink } from "@/server/messages";
import { deleteSingleUseLink, toggleService } from "../actions";
import { SingleUseButton } from "./single-use-button";

export const metadata: Metadata = { title: "Services" };

const KIND_LABEL = { one_on_one: "1:1", group: "Group", package: "Package" } as const;
const LOCATION_LABEL = { in_person: "In person", google_meet: "Google Meet", phone: "Phone call", custom: "Custom" } as const;

async function Services() {
  const { business } = await requireBusiness();
  const [list, templates, openLinks] = await Promise.all([
    db.query.services.findMany({
      where: eq(services.businessId, business.id),
      orderBy: [asc(services.sortOrder), asc(services.name)],
    }),
    loadTemplates(business.id),
    db.query.singleUseLinks.findMany({
      where: and(eq(singleUseLinks.businessId, business.id), isNull(singleUseLinks.usedAt)),
      orderBy: [desc(singleUseLinks.createdAt)],
    }),
  ]);
  const origin = appUrl("");

  if (list.length === 0) {
    return (
      <div className="card p-8 text-center">
        <p className="text-lg font-bold">Add what you offer</p>
        <p className="mt-1 text-muted">A haircut, a consultation, a class. Clients pick one, then a time.</p>
        <Link href="/app/services/new" className="btn-primary mt-5">
          <Plus size={16} /> Add a service
        </Link>
      </div>
    );
  }

  return (
    <>
    <ul className="grid gap-3 sm:grid-cols-2">
      {list.map((s) => {
        const url = appUrl(`/${business.slug}/${s.slug}`);
        const share = messageLink(
          "share_page",
          { business: `${business.name} (${s.name})`, link: url },
          null,
          templates,
          business.defaultLanguage,
        );
        return (
          <li key={s.id} className={`card flex flex-col overflow-hidden ${s.active ? "" : "opacity-70"}`}>
            <div className="h-1.5" style={{ background: s.color }} />
            <div className="flex-1 p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold">{s.name}</p>
                {!s.active ? <span className="badge bg-line text-ink">Hidden</span> : null}
              </div>
              <p className="mt-0.5 text-sm text-muted">
                {s.durationMinutes} min • {LOCATION_LABEL[s.locationKind]} • {KIND_LABEL[s.kind]}
                {s.kind === "group" ? ` (${s.capacity} seats)` : ""}
              </p>
              <p className="mt-2 font-semibold">
                {s.priceMinor > 0 ? formatMoney(s.priceMinor, business.currency) : "Free"}
                {s.depositMinor > 0 ? (
                  <span className="ml-2 text-sm font-medium text-muted">
                    deposit {formatMoney(s.depositMinor, business.currency)}
                  </span>
                ) : null}
              </p>
              {s.requiresApproval ? <p className="mt-1 text-xs text-muted">You approve each booking</p> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-line bg-canvas/50 px-4 py-2.5">
              <CopyButton text={url} />
              <SingleUseButton serviceId={s.id} origin={origin} />
              <a href={share} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm" aria-label="Share on WhatsApp">
                <WhatsAppIcon size={15} />
              </a>
              <Link href={`/${business.slug}/${s.slug}`} target="_blank" className="btn-secondary btn-sm" aria-label="Open booking page">
                <ExternalLink size={15} />
              </Link>
              <div className="ml-auto flex gap-1">
                <form action={toggleService.bind(null, s.id, !s.active)}>
                  <button className="btn-ghost btn-sm">{s.active ? "Hide" : "Show"}</button>
                </form>
                <Link href={`/app/services/${s.id}`} className="btn-ghost btn-sm" aria-label={`Edit ${s.name}`}>
                  <Pencil size={15} />
                </Link>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
    {openLinks.length > 0 ? (
      <section className="mt-8">
        <h2 className="mb-2 flex items-center gap-2 font-bold">
          <Link2 size={18} /> Unused one-time links
        </h2>
        <ul className="card divide-y divide-line">
          {openLinks.map((l) => {
            const service = list.find((s) => s.id === l.serviceId);
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
                <span className="font-semibold">{service?.name ?? "Service"}</span>
                {l.label ? <span className="text-muted">for {l.label}</span> : null}
                <span className="ml-auto flex gap-1">
                  <CopyButton text={appUrl(`/s/${l.token}`)} />
                  <form action={deleteSingleUseLink.bind(null, l.id)}>
                    <button className="btn-ghost btn-sm text-alert">Delete</button>
                  </form>
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    ) : null}
    </>
  );
}

export default function ServicesPage() {
  return (
    <>
      <PageHeader
        title="Services"
        subtitle="What clients can book."
        actions={
          <Link href="/app/services/new" className="btn-primary btn-sm">
            <Plus size={16} /> New service
          </Link>
        }
      />
      <Suspense fallback={<PageSkeleton />}>
        <Services />
      </Suspense>
    </>
  );
}
