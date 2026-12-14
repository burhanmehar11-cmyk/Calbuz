import Link from "next/link";
import { McpAddress } from "@/components/mcp-address";
import { Suspense } from "react";
import { hasPro } from "@/lib/access";
import { requireBusiness } from "@/server/auth";
import { PlanLock } from "@/components/plan-lock";
import { senderStatus } from "@/server/whatsapp";
import { ToolForm } from "./form";
import { COLORS } from "./colors";

function McpSetup() {
  return (
    <section className="card space-y-3 p-5">
      <h2 className="font-bold">Connect ChatGPT or Claude</h2>
      <p className="text-sm text-muted">Add the CalBuz MCP server to find available times and prepare booking links. Clients confirm on CalBuz.</p>
      <McpAddress />
      <Link href="/help/mcp" className="inline-block text-sm font-bold text-brand hover:underline">View setup instructions →</Link>
    </section>
  );
}

async function Tools() {
  const { business: b } = await requireBusiness();
  if (!hasPro(b))
    return (
      <div className="space-y-3">
        <McpSetup />
        <PlanLock feature="Branding, custom domain and developer tools" />
        {b.apiKeyHash && <ToolForm tool="remove-key" label="Revoke API key" />}
        {b.webhookUrl && <ToolForm tool="remove-hook" label="Remove webhook" />}
        {b.customDomain && <ToolForm tool="remove-domain" label="Remove domain" />}
      </div>
    );
  const ready = senderStatus().mode !== "missing" && b.reminderCredits > 0;
  return (
    <div className="space-y-5 [&_h2]:font-bold [&_p]:text-sm [&_p]:text-muted">
      <section className="card space-y-3 p-5">
        <h2>Booking page design</h2>
        <ToolForm tool="brand" label="Save design">
          <label className="label">
            Welcome line
            <input
              className="field"
              name="headline"
              maxLength={90}
              defaultValue={b.brandHeadline ?? ""}
              placeholder="Let’s plan your first session"
            />
          </label>
          <fieldset>
            <legend className="label">Accent colour</legend>
            <div className="flex flex-wrap gap-3">
              {COLORS.map((c) => (
                <label key={c}>
                  <input
                    name="color"
                    value={c}
                    type="radio"
                    aria-label={c}
                    className="peer sr-only"
                    defaultChecked={c === (b.brandColor ?? COLORS[0])}
                  />
                  <span
                    className="block size-8 cursor-pointer rounded-full peer-checked:ring-2 peer-checked:ring-ink peer-checked:ring-offset-2 peer-focus-visible:outline"
                    style={{ background: c }}
                  />
                </label>
              ))}
            </div>
          </fieldset>
        </ToolForm>
        <a className="text-sm font-semibold text-brand" href={`/${b.slug}`} target="_blank" rel="noopener">
          View booking page ↗
        </a>
      </section>
      <section className="card space-y-3 p-5">
        <h2>Booking domain</h2>
        <p>For book.example.com add a DNS TXT record at _calbuz.book.example.com with this value.</p>
        <code className="block break-all">{b.domainChallenge}</code>
        <p>
          After verification, contact CalBuz support to attach your domain to Vercel and configure HTTPS. Your original
          booking link stays active.
        </p>
        <ToolForm tool="domain" label="Verify domain" remove={b.customDomain ? "remove-domain" : undefined}>
          <input
            className="field"
            name="host"
            aria-label="Booking subdomain"
            defaultValue={b.customDomain ?? ""}
            placeholder="book.example.com"
            required
          />
        </ToolForm>
      </section>
      <section className="card space-y-3 p-5">
        <h2>WhatsApp appointment reminders</h2>
        <p>
          One credit per sent reminder. Only clients who opt in receive a message, usually a day before the visit.{" "}
          {b.reminderCredits} credits remaining.
        </p>
        {!ready && <p>Contact support for sender setup and credits. Manual WhatsApp links stay free.</p>}
        <ToolForm tool="reminders">
          <label className="flex gap-2">
            <input
              name="enabled"
              type="checkbox"
              disabled={!ready && !b.automaticReminders}
              defaultChecked={b.automaticReminders}
            />
            Offer automatic reminders
          </label>
        </ToolForm>
      </section>
      <McpSetup />
      <section className="card space-y-3 p-5">
        <h2>Bookings API</h2>
        <p>
          Read up to 100 appointments per request at <code>GET /api/v1/bookings</code>. Send your key as a Bearer token.
          Pass the next cursor as <code>?after=</code> for the next page. Keys are shown once.
        </p>
        <p>To read your schedule through MCP, use the same key in a trusted client’s secure Bearer token setting. Keep keys out of chat. Revoking a key disconnects both integrations.</p>
        <ToolForm
          tool="key"
          label={b.apiKeyHash ? "Replace existing API key" : "Generate API key"}
          remove={b.apiKeyHash ? "remove-key" : undefined}
        />
      </section>
      <section className="card space-y-3 p-5">
        <h2>Booking webhooks</h2>
        <p>
          Send appointment IDs, times and status to a Zapier Catch Hook or Make webhook. No client contact details are
          sent. Each save replaces your signing secret.
        </p>
        <ToolForm
          tool="hook"
          label={b.webhookUrl ? "Replace webhook" : "Connect webhook"}
          remove={b.webhookUrl ? "remove-hook" : undefined}
        >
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
    </div>
  );
}
export default function ToolsPage() {
  return (
    <Suspense>
      <Tools />
    </Suspense>
  );
}
