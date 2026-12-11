import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Search, UserX } from "lucide-react";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { formatPhone } from "@/lib/phone";
import { formatDate } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { bookingPageUrl, loadTemplates, messageLink } from "@/server/messages";
import { clientsWithStats } from "@/server/owner";

export const metadata: Metadata = { title: "Clients" };

const FILTERS = [
  { id: "all", label: "All" },
  { id: "upcoming", label: "Upcoming" },
  { id: "no_shows", label: "No-shows" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];

async function Clients({
  searchParams,
}: {
  searchParams: PageProps<"/app/clients">["searchParams"];
}) {
  const { business } = await requireBusiness();
  const sp = await searchParams;
  const filter: Filter = FILTERS.some((f) => f.id === sp.filter)
    ? (sp.filter as Filter)
    : "all";
  const q = typeof sp.q === "string" ? sp.q.slice(0, 60) : "";
  const [rows, templates] = await Promise.all([
    clientsWithStats(business.id, new Date(), { q, filter }),
    loadTemplates(business.id),
  ]);
  const tz = business.timezone;

  return (
    <>
      <form className="mb-4 flex gap-2" role="search">
        {filter !== "all" ? (
          <input type="hidden" name="filter" value={filter} />
        ) : null}
        <div className="relative flex-1">
          <Search
            size={18}
            className="absolute top-1/2 left-3 -translate-y-1/2 text-muted"
          />
          <input
            className="field pl-10"
            name="q"
            defaultValue={q}
            placeholder="Search by name or number"
            aria-label="Search clients"
          />
        </div>
        <button className="btn-secondary">Search</button>
      </form>
      <div className="mb-5 flex gap-2">
        {FILTERS.map((f) => {
          const params = new URLSearchParams();
          if (f.id !== "all") params.set("filter", f.id);
          if (q) params.set("q", q);
          const href = `/app/clients${params.size ? `?${params}` : ""}`;
          return (
            <Link
              key={f.id}
              href={href}
              className={`btn-sm btn ${filter === f.id ? "bg-ink text-canvas" : "border border-line bg-surface text-ink"}`}
            >
              {f.label}
            </Link>
          );
        })}
      </div>

      {rows.length === 0 ? (
        <p className="card p-6 text-center text-muted">
          {q
            ? "No clients match that search."
            : "Clients appear here after their first booking."}
        </p>
      ) : (
        <ul className="card divide-y divide-line">
          {rows.map(({ client, visits, noShows, nextVisit, lastVisit }) => {
            const chat = messageLink(
              "rebook",
              {
                name: client.name.split(" ")[0],
                business: business.name,
                link: bookingPageUrl(business),
              },
              client.phone,
              templates,
              business.defaultLanguage,
            );
            return (
              <li key={client.id} className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-bold">{client.name}</p>
                    {noShows > 0 ? (
                      <span className="badge bg-alert/10 text-alert">
                        <UserX size={12} /> {noShows} no-show
                        {noShows > 1 ? "s" : ""}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm text-muted">
                    {[formatPhone(client.phone), client.email]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {visits} visit{visits === 1 ? "" : "s"}
                    {lastVisit ? ` · last ${formatDate(lastVisit, tz)}` : ""}
                    {nextVisit ? (
                      <span className="font-semibold text-brand">
                        {" "}
                        · next {formatDate(nextVisit, tz)}
                      </span>
                    ) : null}
                  </p>
                </div>
                {client.phone ? (
                  <a
                    href={chat}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-whatsapp/15 text-[#128C4A] hover:bg-whatsapp/25"
                    aria-label={`Chat with ${client.name} on WhatsApp`}
                    title="Rebook nudge on WhatsApp"
                  >
                    <WhatsAppIcon size={20} />
                  </a>
                ) : client.email ? (
                  <a
                    href={`mailto:${client.email}`}
                    className="btn-secondary btn-sm shrink-0"
                  >
                    Email
                  </a>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default function ClientsPage(props: PageProps<"/app/clients">) {
  return (
    <>
      <PageHeader
        title="Clients"
        subtitle="Everyone who has booked with you."
      />
      <Suspense fallback={<PageSkeleton />}>
        <Clients searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
