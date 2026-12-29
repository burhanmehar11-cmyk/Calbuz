import { ImportForm } from "./import-form";
import { canOffer } from "@/lib/access";
import { PlanLock } from "@/components/plan-lock";
import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { ExternalLink, Link2, Plus, Trash2 } from "lucide-react";
import { db } from "@/db";
import { services, singleUseLinks } from "@/db/schema";
import { CopyButton } from "@/components/copy-button";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { Tabs } from "@/components/tabs";
import { extrasOf } from "@/lib/extras";
import { formatMoney } from "@/lib/money";
import { priceLabel, taxFor } from "@/lib/tax";
import { formatDate } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { bookingPageUrl, clientUrl, loadTemplates, messageLink } from "@/server/messages";
import { deleteSingleUseLink } from "../actions";
import { BusinessAvatar } from "@/components/business-avatar";
import { OneTimeLinkForm } from "./one-time-link-form";
import { ServiceGrid, type ServiceCardData } from "./service-grid";

export const metadata: Metadata = { title: "Scheduling" };

const KIND_LABEL = { one_on_one: "One-on-one", group: "Group", package: "Package" } as const;
const LOCATION_LABEL = { in_person: "In person", google_meet: "Google Meet", zoom: "Zoom", teams: "Microsoft Teams", phone: "Phone call", custom: "Online" } as const;

async function Scheduling({ searchParams }: { searchParams: PageProps<"/app/services">["searchParams"] }) {
  const { business } = await requireBusiness();
  const tab = (await searchParams).tab === "links" ? "links" : "services";
  const [allServices, templates, links] = await Promise.all([
    db.query.services.findMany({
      where: eq(services.businessId, business.id),
      orderBy: [asc(services.sortOrder), asc(services.name)],
    }),
    loadTemplates(business),
    db.query.singleUseLinks.findMany({
      where: and(eq(singleUseLinks.businessId, business.id), isNull(singleUseLinks.usedAt)),
      orderBy: [desc(singleUseLinks.createdAt)],
    }),
  ]);
  const list = allServices.filter((s) => canOffer(business, s));
  const locked = allServices.filter((s) => !canOffer(business, s));
  const openLinks = links.filter((l) => list.some((s) => s.id === l.serviceId));
  const origin = clientUrl(business);
  const pagePath = `/${business.slug}`;

  const tabs = (
    <>
    <Tabs
      label="Scheduling"
      tabs={[
        { href: "/app/services", label: "Services", active: tab === "services", count: list.length },
        { href: "/app/services?tab=links", label: "One-time links", active: tab === "links", count: openLinks.length },
      ]}
    />
    {locked.length > 0 && <div className="my-4"><PlanLock feature={`Paused until upgrade · ${locked.map((s) => s.name).join(", ")}`} /></div>}
    </>
  );

  if (tab === "links") {
    return (
      <>
        {tabs}
        {list.length === 0 ? (
          <p className="rounded-[16px] border border-dashed border-line bg-surface p-8 text-center text-muted">
            Add a service first, then make one-time links for it.
          </p>
        ) : (
          <OneTimeLinkForm services={list.map((s) => ({ id: s.id, name: s.name }))} origin={origin} />
        )}
        <section className="mt-8">
          <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
            <Link2 size={18} /> Unused one-time links
          </h2>
          {openLinks.length === 0 ? (
            <p className="rounded-[16px] border border-dashed border-line bg-surface p-6 text-center text-muted">
              No unused links. Links disappear from here once someone books with them.
            </p>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-[16px] border border-line bg-surface">
              {openLinks.map((l) => {
                const service = list.find((s) => s.id === l.serviceId);
                const url = clientUrl(business, `/s/${l.token}`);
                return (
                  <li key={l.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: service?.color ?? "#3B35E1" }} />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-ink">
                        {service?.name ?? "Service"}
                        {l.label ? <span className="font-medium text-muted"> for {l.label}</span> : null}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {url.replace(/^https?:\/\//, "")} · made {formatDate(l.createdAt, business.timezone)}
                      </p>
                    </div>
                    <CopyButton text={url} />
                    <form action={deleteSingleUseLink.bind(null, l.id)}>
                      <button className="btn-ghost btn-sm text-muted hover:text-alert" aria-label="Delete link">
                        <Trash2 size={15} />
                      </button>
                    </form>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </>
    );
  }

  const cards: ServiceCardData[] = list.map((s) => {
    const url = clientUrl(business, `/${business.slug}/${s.slug}`);
    return {
      id: s.id,
      name: s.name,
      path: `/${business.slug}/${s.slug}`,
      url,
      whatsappShare: messageLink(
        "share_page",
        { business: `${business.name} (${s.name})`, link: url },
        null,
        templates,
        business.defaultLanguage,
      ),
      color: s.color,
      active: s.active,
      meta: [
        `${s.durationMinutes} min`,
        s.kind === "package" ? `Package · ${s.sessionsCount} sessions` : KIND_LABEL[s.kind] + (s.kind === "group" ? ` (${s.capacity} seats)` : ""),
        LOCATION_LABEL[s.locationKind],
      ].join(" · "),
      price: priceLabel(s.priceMinor, business.currency, taxFor(business, s)),
      extra:
        [
          s.depositMinor > 0 ? `${formatMoney(s.depositMinor, business.currency)} deposit` : null,
          s.requiresApproval ? "You approve each booking" : null,
          extrasOf(s, business).length > 0 ? `${s.extras.length} extra${s.extras.length > 1 ? "s" : ""}` : null,
          s.questions.length > 0 ? `${s.questions.length} question${s.questions.length > 1 ? "s" : ""}` : null,
        ]
          .filter(Boolean)
          .join(" · ") || null,
    };
  });

  return (
    <>
      {tabs}
      <div className="mb-6 flex flex-wrap items-center gap-4 rounded-[16px] border border-line bg-surface p-4">
        <BusinessAvatar name={business.name} logoId={business.logoId} size={48} />
        <div className="min-w-0 flex-1">
          <p className="font-bold text-ink">{business.name}</p>
          <p className="truncate text-sm text-muted">{bookingPageUrl(business).replace(/^https?:\/\//, "")}</p>
        </div>
        <div className="flex gap-2">
          <CopyButton text={bookingPageUrl(business)} />
          <Link href={pagePath} target="_blank" className="btn-secondary btn-sm">
            <ExternalLink size={15} /> View booking page
          </Link>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="rounded-[16px] border border-dashed border-line bg-surface p-10 text-center">
          <p className="text-lg font-bold">Add what you offer</p>
          <p className="mt-1 text-muted">A haircut, a consultation, a class. Clients pick one, then a time.</p>
          <Link href="/app/services/new" className="btn-primary mt-5">
            <Plus size={16} /> New service
          </Link>
        </div>
      ) : (
        <ServiceGrid services={cards} origin={origin} />
      )}
    </>
  );
}

export default function ServicesPage(props: PageProps<"/app/services">) {
  return (
    <>
      <PageHeader
        title="Scheduling"
        subtitle="What clients can book, and the links to share."
        actions={
          <Link href="/app/services/new" className="btn-primary btn-sm">
            <Plus size={16} /> New service
          </Link>
        }
      />
      <ImportForm />
      <Suspense fallback={<PageSkeleton />}>
        <Scheduling searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
