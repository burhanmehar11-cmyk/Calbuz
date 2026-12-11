import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { CheckCircle2, Info, XCircle } from "lucide-react";
import { db } from "@/db";
import { businesses, services } from "@/db/schema";
import { PageSkeleton } from "@/components/page-header";
import { explainSlot } from "@/lib/slot-explain";
import { formatMinutes, isDateKey, parseTimeToMinutes, zonedToUtc } from "@/lib/time";
import { recordEventSafe } from "@/server/activity";
import { loadAvailabilityInput } from "@/server/availability";
import { requireStaff } from "@/server/staff";
import { Mono, Panel, Pill } from "../../ui";

export const metadata: Metadata = { title: "Slot check" };

type SP = Record<string, string | string[] | undefined>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const ICON = { pass: CheckCircle2, fail: XCircle, info: Info };
const ICON_CLASS = { pass: "text-success", fail: "text-alert", info: "text-brand" };

async function SlotCheck({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await requireStaff("bookings.diagnose", "admin.slot_check");
  const sp = await searchParams;
  const workspaceId = /^[0-9a-f-]{36}$/.test(str(sp.workspace)) ? str(sp.workspace) : "";
  const business = workspaceId ? await db.query.businesses.findFirst({ where: eq(businesses.id, workspaceId) }) : null;
  const list = business
    ? await db.query.services.findMany({ where: eq(services.businessId, business.id), orderBy: asc(services.sortOrder) })
    : [];
  const service = list.find((s) => s.id === sp.service) ?? null;
  const date = isDateKey(sp.date) ? sp.date : "";
  const minute = parseTimeToMinutes(str(sp.time));

  let result: ReturnType<typeof explainSlot> | null = null;
  let instant: Date | null = null;
  if (business && service && date && minute !== null) {
    const now = new Date();
    instant = zonedToUtc(date, minute, business.timezone);
    // Read-only: loads the same inputs the booking page uses; reserves nothing.
    const input = await loadAvailabilityInput(db, business, service, date, 1, now);
    result = explainSlot(input, instant);
    await recordEventSafe({
      key: "staff.slot_check",
      category: "staff",
      businessId: business.id,
      actor: { type: "staff", id: ctx.user.id },
      target: { type: "service", id: service.id },
      channel: "web",
      result: "ok",
      metadata: { available: result.available, date },
    });
  }

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-1 text-[14px] text-muted">
        <Link href="/admin/bookings" className="hover:text-ink">Bookings</Link> / Slot check
      </nav>
      <h1 className="mb-1 text-[34px] font-bold tracking-[-0.02em]">Why is this time unavailable?</h1>
      <p className="mb-5 text-muted">Runs the booking page&rsquo;s own slot engine against current data. Read-only: it never holds or books a time.</p>

      <Panel>
        <form className="grid gap-3 pt-5 sm:grid-cols-2 lg:grid-cols-[1.4fr_1.4fr_1fr_0.8fr_auto] lg:items-end" method="get">
          <div>
            <label className="label" htmlFor="workspace">Workspace ID</label>
            <input id="workspace" name="workspace" className="field font-mono text-[13px]" defaultValue={workspaceId} placeholder="uuid" required />
          </div>
          <div>
            <label className="label" htmlFor="service">Service</label>
            <select id="service" name="service" className="field" defaultValue={service?.id ?? ""} disabled={!business}>
              {!business ? <option value="">Enter a workspace first</option> : null}
              {list.map((s) => (
                <option key={s.id} value={s.id}>{s.name}{s.active ? "" : " (off)"}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="date">Date{business ? ` (${business.timezone})` : ""}</label>
            <input id="date" name="date" type="date" className="field" defaultValue={date} />
          </div>
          <div>
            <label className="label" htmlFor="time">Time</label>
            <input id="time" name="time" type="time" className="field" defaultValue={str(sp.time)} />
          </div>
          <button className="btn-primary">{business ? "Check" : "Load"}</button>
        </form>
        {workspaceId && !business ? <p className="mt-3 text-sm text-alert">No workspace with that ID.</p> : null}
      </Panel>

      {result && instant && business && service ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Panel title="Checks, in the engine's order" action={result.available ? <Pill tone="good">Available</Pill> : <Pill tone="bad">Not available</Pill>}>
            <ol className="space-y-3">
              {result.checks.map((c) => {
                const Icon = ICON[c.state];
                return (
                  <li key={c.id} className="flex gap-3">
                    <Icon size={20} className={`mt-0.5 shrink-0 ${ICON_CLASS[c.state]}`} aria-label={c.state} />
                    <div>
                      <p className="font-bold">{c.label}</p>
                      <p className="text-[14px] text-muted">{c.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
            <p className="mt-4 border-t border-line pt-3 text-[13px] text-muted">
              Current check at {new Date().toISOString().slice(11, 16)} UTC. Busy times show counts only, never booking details.
            </p>
          </Panel>
          <Panel title={`Open times that day`}>
            {result.openMinutes.length === 0 ? (
              <p className="text-sm text-muted">The booking page offers no times for {service.name} on this date.</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {result.openMinutes.map((m) => (
                  <li key={m}><Mono>{formatMinutes(m)}</Mono></li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      ) : null}
    </>
  );
}

export default function Page(props: { searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SlotCheck searchParams={props.searchParams} />
    </Suspense>
  );
}
