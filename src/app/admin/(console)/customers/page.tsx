import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { PageSkeleton } from "@/components/page-header";
import { Tabs } from "@/components/tabs";
import { maskEmail, shortId } from "@/lib/mask";
import { onTrial } from "@/lib/access";
import { PLAN_NAME } from "@/server/billing/paddle";
import { roleCan, ROLE_LABELS } from "@/lib/staff-roles";
import { decodeCursor, listUsers, listWorkspaces } from "@/server/admin/queries";
import { requireStaff } from "@/server/staff";
import { Empty, Mono, NextPage, Pill, td, th, utcDay, ago } from "../ui";
import { customerSearch } from "./actions";

export const metadata: Metadata = { title: "Customers" };

const FILTERS = [
  { id: "", label: "All" },
  { id: "no_service", label: "No live service" },
  { id: "no_booking", label: "No online booking" },
  { id: "paid_plan_field", label: "Pro or Team" },
  { id: "tags", label: "Google tag or Pixel" },
] as const;

const NOTICES: Record<string, string> = {
  no_match: "No account matched that email.",
  email_search_not_allowed: "Your role can't search by email. Search by name, link or ID.",
};

type SP = Record<string, string | string[] | undefined>;
const str = (v: unknown) => (typeof v === "string" ? v : "");

async function Customers({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await requireStaff("customers.view", "admin.customers");
  const contacts = roleCan(ctx.staff.role, "customers.reveal");
  const sp = await searchParams;
  const tab = sp.tab === "users" ? "users" : "workspaces";
  const q = str(sp.q).slice(0, 120);
  const filter = FILTERS.some((f) => f.id === sp.filter) ? str(sp.filter) : "";
  const cursor = decodeCursor(sp.cursor);
  const keep = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ tab, ...(q ? { q } : {}), ...(filter ? { filter } : {}), ...extra });
    return `/admin/customers?${p}`;
  };
  const notice = NOTICES[str(sp.notice)];

  return (
    <>
      <h1 className="mb-1 text-[34px] font-bold tracking-[-0.02em]">Customers</h1>
      <p className="mb-5 text-muted">View account details and signup sources. Plans apply to individual workspaces.</p>
      <Tabs
        label="Customer views"
        tabs={[
          { href: "/admin/customers?tab=workspaces", label: "Workspaces", active: tab === "workspaces" },
          { href: "/admin/customers?tab=users", label: "Users", active: tab === "users" },
        ]}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form action={customerSearch} className="relative w-full max-w-sm" role="search">
          <input type="hidden" name="tab" value={tab} />
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <label htmlFor="cq" className="sr-only">Search</label>
          <input id="cq" name="q" defaultValue={q} className="field h-10 pl-9 text-[14px]" placeholder={tab === "users" ? "Name, ID or exact email" : "Name, link or ID"} />
        </form>
        {tab === "workspaces" ? (
          <nav aria-label="Filters" className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <Link
                key={f.id}
                href={`/admin/customers?tab=workspaces${q ? `&q=${encodeURIComponent(q)}` : ""}${f.id ? `&filter=${f.id}` : ""}`}
                aria-current={filter === f.id ? "true" : undefined}
                className={`rounded-[10px] border px-2.5 py-1 text-[13px] font-bold ${filter === f.id ? "border-brand bg-tint text-brand" : "border-line bg-surface text-muted hover:text-ink"}`}
              >
                {f.label}
              </Link>
            ))}
          </nav>
        ) : null}
        {q || filter ? (
          <Link href={`/admin/customers?tab=${tab}`} className="text-sm font-bold text-brand">
            Clear
          </Link>
        ) : null}
      </div>
      {notice ? <p role="status" className="mb-4 rounded-[10px] bg-tint px-3.5 py-2.5 text-sm text-ink">{notice}</p> : null}

      <section className="overflow-hidden rounded-[20px] border border-line bg-surface">
        {tab === "workspaces" ? <Workspaces contacts={contacts} q={q} filter={filter} cursor={cursor} keep={keep} /> : <UsersTable contacts={contacts} q={q} cursor={cursor} keep={keep} />}
      </section>
    </>
  );
}

async function Workspaces({ contacts, q, filter, cursor, keep }: { contacts:boolean; q: string; filter: string; cursor: ReturnType<typeof decodeCursor>; keep: (e: Record<string, string>) => string }) {
  const { rows, next } = await listWorkspaces({ q, filter, cursor });
  if (rows.length === 0) return <Empty>No workspaces match.</Empty>;
  return (
    <>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[900px]">
          <thead className="border-b border-line bg-canvas/60">
            <tr>
              <th className={th}>Workspace</th>
              <th className={th}>Owner</th>
              <th className={th}>Signup source</th>
              <th className={th}>Created · UTC</th>
              <th className={th}>Plan</th>
              <th className={th}>Services</th>
              <th className={th}>Bookings · 30 d</th>
              <th className={th}>Last booking</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((w) => (
              <tr key={w.id} className="hover:bg-canvas/60">
                <td className={td}>
                  <Link href={`/admin/customers/${w.id}`} className="font-bold hover:text-brand">
                    {w.name}
                  </Link>
                  <p className="text-[12px] text-muted">
                    /{w.slug} · <Mono title={w.id}>{shortId(w.id)}</Mono>
                    {w.suspendedAt ? <span className="ml-1.5"><Pill tone="bad">Suspended</Pill></span> : null}
                    {w.isStaff ? <span className="ml-1.5"><Pill tone="info">staff</Pill></span> : null}
                  </p>
                </td>
                <td className={td}>
                  <Mono>{contacts ? w.ownerEmail : maskEmail(w.ownerEmail)}</Mono>
                  <p className="text-[12px] text-muted">{w.ownerGoogle ? "Google-verified" : "Password, unverified"}</p>
                </td>
                <td className={td}>{w.signupSource ?? "Unknown"}</td>
                <td className={td}><Mono>{utcDay(w.createdAt)}</Mono></td>
                <td className={td}><Link className="font-bold text-brand" href={`/admin/customers/${w.id}?tab=plan`}>{onTrial(w)?"Pro trial":PLAN_NAME[w.plan]}</Link></td>
                <td className={td}>
                  {w.services === 0 ? <Pill tone="warn">none live</Pill> : <Mono>{w.services}</Mono>}
                </td>
                <td className={td}><Mono>{w.bookings30d}</Mono></td>
                <td className={`${td} text-muted`}>{w.lastBookingAt ? ago(w.lastBookingAt) : "never"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <NextPage href={next ? keep({ cursor: next }) : null} />
    </>
  );
}

async function UsersTable({ contacts, q, cursor, keep }: { contacts:boolean; q: string; cursor: ReturnType<typeof decodeCursor>; keep: (e: Record<string, string>) => string }) {
  const { rows, next } = await listUsers({ q, cursor });
  if (rows.length === 0) return <Empty>No users match.</Empty>;
  return (
    <>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[820px]">
          <thead className="border-b border-line bg-canvas/60">
            <tr>
              <th className={th}>User</th>
              <th className={th}>Email</th>
              <th className={th}>Signup source</th>
              <th className={th}>Verification</th>
              <th className={th}>Joined · UTC</th>
              <th className={th}>Workspaces</th>
              <th className={th}>Last sign-in</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((u) => (
              <tr key={u.id} className="hover:bg-canvas/60">
                <td className={td}>
                  <Link href={`/admin/customers/users/${u.id}`} className="font-bold hover:text-brand">
                    {u.name}
                  </Link>
                  <p className="text-[12px] text-muted">
                    <Mono title={u.id}>{shortId(u.id)}</Mono>
                    {u.staffRole ? <span className="ml-1.5"><Pill tone="info">{ROLE_LABELS[u.staffRole]}</Pill></span> : null}
                  </p>
                </td>
                <td className={td}><Mono>{contacts ? u.email : maskEmail(u.email)}</Mono></td>
                <td className={td}>{u.signupSource ?? "Unknown"}</td>
                <td className={td}>{u.google ? <Pill tone="good">Google</Pill> : <Pill tone="neutral">Password</Pill>}</td>
                <td className={td}><Mono>{utcDay(u.createdAt)}</Mono></td>
                <td className={td}><Mono>{u.workspaces}</Mono></td>
                <td className={`${td} text-muted`}>{u.lastLoginAt ? ago(u.lastLoginAt) : "no record"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <NextPage href={next ? keep({ cursor: next }) : null} />
    </>
  );
}

export default function CustomersPage(props: { searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Customers searchParams={props.searchParams} />
    </Suspense>
  );
}
