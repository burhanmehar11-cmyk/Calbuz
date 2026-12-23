import type { Metadata } from "next";
import { BrandTile, type Brand } from "@/components/brand-logo";
import Link from "next/link";
import { Suspense } from "react";
import { Bot, KeyRound, Webhook } from "lucide-react";
import { McpAddress } from "@/components/mcp-address";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import { CopyButton } from "@/components/copy-button";
import { hasPro } from "@/lib/access";
import { siteUrl } from "@/lib/seo";
import { requireBusiness } from "@/server/auth";
import { ToolForm } from "../settings/tools/form";

export const metadata: Metadata = { title: "Automations" };

const TOOLS = [
  ["list_services", "Your public services, prices and lengths"],
  ["get_availability", "Live open times, up to seven days at once"],
  ["prepare_booking", "A booking link with the chosen time filled in"],
  ["list_bookings", "Your own appointments (Pro, with an API key)"],
] as const;

function Heading({ icon: Icon, brands, title, children }: { icon: typeof Bot; brands?: Brand[]; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      {brands ? (
        <BrandTile brands={brands} size={40} />
      ) : (
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-tint text-brand">
          <Icon size={20} />
        </span>
      )}
      <div>
        <h2 className="font-bold">{title}</h2>
        {children ? <p className="text-sm text-muted">{children}</p> : null}
      </div>
    </div>
  );
}

async function Automations() {
  const { business: b } = await requireBusiness();
  const pro = hasPro(b);
  const page = siteUrl(`/${b.slug}`);
  return (
    <div className="space-y-5">
      <section className="card space-y-4 p-5" data-testid="mcp-setup">
        <Heading icon={Bot} brands={["claude", "openai"]} title="AI agents: Claude and ChatGPT">
          Connect CalBuz to an AI assistant with MCP. It can look up your services, find open times and prepare booking links.
          Clients still confirm on CalBuz.
        </Heading>
        <div>
          <p className="label">1. Copy the server URL</p>
          <McpAddress />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-line p-4 text-sm">
            <p className="font-bold">2. Claude</p>
            <p className="mt-1 text-muted">
              Settings → Connectors → <span className="font-semibold text-ink">Add custom connector</span>. Name it CalBuz, paste the
              URL, and leave authentication off.
            </p>
          </div>
          <div className="rounded-xl border border-line p-4 text-sm">
            <p className="font-bold">2. ChatGPT</p>
            <p className="mt-1 text-muted">
              Settings → Apps → <span className="font-semibold text-ink">Create</span> (you may need developer mode under Advanced).
              Name it CalBuz and paste the URL.
            </p>
          </div>
        </div>
        <div>
          <p className="label">3. Give it your booking page</p>
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
            <code className="break-all text-sm text-ink">{page}</code>
            <CopyButton text={page} label="Copy link" className="btn-secondary btn-sm ml-auto" />
          </div>
          <p className="hint">Try: “When is {b.name} free next week after 2 pm? Prepare a link for the first time.”</p>
        </div>
        <div>
          <p className="label">What the assistant can do</p>
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {TOOLS.map(([name, what]) => (
              <li key={name} className="rounded-lg bg-canvas px-3 py-2">
                <code className="font-semibold text-ink">{name}</code>
                <span className="block text-muted">{what}</span>
              </li>
            ))}
          </ul>
        </div>
        <Link href="/help/mcp" className="inline-block text-sm font-bold text-brand hover:underline">
          Full setup guide →
        </Link>
      </section>

      {pro ? (
        <>
          <section className="card space-y-3 p-5" data-testid="api-key">
            <Heading icon={KeyRound} title="API key: private schedule access">
              Lets a trusted assistant read your appointments through MCP (list_bookings), and your own tools read up to 100
              appointments per request at <code>GET /api/v1/bookings</code>.
            </Heading>
            <div className="rounded-[12px] bg-canvas p-3 text-sm" data-testid="members-api">
              <p className="font-semibold text-ink">Members API <span className="ml-1 rounded-full bg-ink px-2 py-0.5 text-xs font-bold text-white">Team</span></p>
              <p className="mt-1 text-muted">
                Keep your <Link href="/app/members" className="font-semibold text-brand">Members</Link> in step with your own membership
                system. <code>POST /api/v1/members</code> with <code>{"{ email, name, externalId }"}</code> adds or updates a member and
                returns their personal <code>bookingUrl</code>. <code>PATCH /api/v1/members/&#123;id&#125;</code> with{" "}
                <code>{"{ active: false }"}</code> ends their perks; <code>GET /api/v1/members?email=…</code> looks one up.
              </p>
            </div>
            <p className="text-sm text-muted">
              Send the key as a Bearer token in the client’s secure Authorization header, never in a chat or a URL. Pass the next
              cursor as <code>?after=</code> for the next page. Keys are shown once; revoking one disconnects both.
            </p>
            <ToolForm
              tool="key"
              label={b.apiKeyHash ? "Replace existing API key" : "Generate API key"}
              remove={b.apiKeyHash ? "remove-key" : undefined}
            />
          </section>
          <section className="card space-y-3 p-5" data-testid="webhooks">
            <Heading icon={Webhook} brands={["zapier", "make", "n8n"]} title="Zapier, Make, n8n and Pipedream">
              Send each new, moved or cancelled booking to a Zapier Catch Hook, Make, n8n Cloud or Pipedream webhook, then
              update a sheet, a CRM or your team chat. Appointment IDs, times and status are sent; client contact details are not.
            </Heading>
            <p className="text-sm text-muted">
              {b.webhookUrl ? "A webhook is connected. " : ""}Each save replaces your signing secret.
            </p>
            <ToolForm tool="hook" label={b.webhookUrl ? "Replace webhook" : "Connect webhook"} remove={b.webhookUrl ? "remove-hook" : undefined}>
              <input
                className="field"
                type="url"
                name="url"
                aria-label="Webhook URL"
                placeholder="https://hooks.zapier.com/hooks/catch/…"
                required
              />
            </ToolForm>
          </section>
        </>
      ) : (
        <div className="space-y-3">
          <PlanLock feature="Private schedule access for AI agents, the Bookings API, and Zapier or Make webhooks" />
          {b.apiKeyHash && <ToolForm tool="remove-key" label="Revoke API key" />}
          {b.webhookUrl && <ToolForm tool="remove-hook" label="Remove webhook" />}
        </div>
      )}
    </div>
  );
}

export default function AutomationsPage() {
  return (
    <>
      <PageHeader title="Automations" subtitle="Connect AI agents like Claude and ChatGPT, and your other tools." />
      <Suspense fallback={<PageSkeleton />}>
        <Automations />
      </Suspense>
    </>
  );
}
