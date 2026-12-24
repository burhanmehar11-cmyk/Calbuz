import { JsonLd } from "@/components/landing/json-ld";
import Link from "next/link";
import type { ReactNode } from "react";
import { pageMetadata, siteUrl } from "@/lib/seo";

const description =
  "CalBuz API documentation: authentication, the Bookings API, the Members API, signed booking webhooks for Zapier, Make, n8n and Pipedream, and the MCP server for ChatGPT and Claude.";

export const metadata = pageMetadata(
  "/developers",
  "API documentation: bookings, members and webhooks",
  "CalBuz API docs: API keys, the Bookings and Members APIs, signed booking webhooks for Zapier, Make and n8n, and the MCP server for ChatGPT and Claude.",
);

const Code = ({ children }: { children: string }) => (
  <pre className="overflow-x-auto rounded-xl bg-ink p-4 text-[13px] leading-relaxed text-white"><code>{children}</code></pre>
);

function Section({ id, title, plan, children }: { id: string; title: string; plan?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 space-y-4 border-t border-line pt-10">
      <h2 className="flex flex-wrap items-center gap-3 text-2xl font-bold tracking-tight">
        {title}
        {plan ? <span className="rounded-full bg-tint px-3 py-1 text-xs font-bold text-brand">{plan}</span> : null}
      </h2>
      {children}
    </section>
  );
}

function Endpoint({ method, path, children }: { method: string; path: string; children: ReactNode }) {
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-surface p-5">
      <p className="font-mono text-sm font-bold text-ink"><span className="mr-2 rounded bg-brand px-2 py-0.5 text-on-brand">{method}</span>{path}</p>
      <div className="space-y-3 text-[15px] leading-relaxed text-muted">{children}</div>
    </div>
  );
}

export default function DevelopersPage() {
  const api = siteUrl("/api/v1");
  return (
    <div className="mx-auto max-w-3xl px-5 pb-16" data-testid="developer-docs">
      <JsonLd data={{
        "@type": "TechArticle", headline: "CalBuz API documentation", description, url: siteUrl("/developers"),
        inLanguage: "en", proficiencyLevel: "Beginner",
        publisher: { "@type": "Organization", name: "CalBuz", url: siteUrl("/") },
      }} />
      <header className="py-12 lg:py-16">
        <p className="eyebrow text-brand">Developers</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight text-balance sm:text-5xl">CalBuz API documentation</h1>
        <p className="mt-4 text-lg text-muted">{description}</p>
        <nav className="mt-6 flex flex-wrap gap-2 text-sm font-semibold">
          {[["#auth", "Authentication"], ["#bookings", "Bookings API"], ["#members", "Members API"], ["#webhooks", "Webhooks"], ["#mcp", "MCP"], ["#errors", "Errors"]].map(([href, label]) => (
            <a key={href} href={href} className="rounded-full border border-line bg-surface px-3 py-1.5 text-ink hover:text-brand">{label}</a>
          ))}
        </nav>
      </header>

      <div className="space-y-10">
        <Section id="auth" title="Authentication" plan="Pro and Team">
          <p className="text-muted">
            Generate an API key in the CalBuz dashboard under Automations. Keys start with <code>cb_</code> and are shown once.
            Send the key in the Authorization header of every request. Never put it in a URL, a chat or public code. Replacing or
            revoking a key in Automations stops the old one at once.
          </p>
          <Code>{`Authorization: Bearer cb_…`}</Code>
          <p className="text-muted">All endpoints live under <code>{api}</code>, take and return JSON, and are never cached.</p>
        </Section>

        <Section id="bookings" title="Bookings API" plan="Pro and Team">
          <Endpoint method="GET" path="/api/v1/bookings">
            <p>Your workspace&rsquo;s bookings in the order they were made, 100 per page. Pass the <code>next</code> value as <code>?after=</code> to get the next page; <code>next</code> is null on the last page.</p>
            <p>Each booking has <code>id</code>, <code>code</code>, <code>status</code> (<code>confirmed</code>, <code>pending_approval</code> or <code>cancelled</code>), <code>serviceId</code>, <code>service</code>, <code>start</code>, <code>end</code> (ISO 8601, UTC) and <code>staffId</code>. Client contact details are not included.</p>
            <Code>{`curl ${api}/bookings?after=0 \\
  -H "Authorization: Bearer $CALBUZ_KEY"

{ "bookings": [ { "id": "…", "code": 1024, "status": "confirmed",
    "serviceId": "…", "service": "Consultation",
    "start": "2026-12-28T10:00:00.000Z", "end": "2026-12-28T10:30:00.000Z",
    "staffId": null } ],
  "next": null }`}</Code>
          </Endpoint>
        </Section>

        <Section id="members" title="Members API" plan="Team">
          <p className="text-muted">
            Keep CalBuz <Link href="/features/membership-booking" className="font-semibold text-brand">members</Link> in step with your own
            membership system. Each member has a personal <code>bookingUrl</code>; booking through it applies the member perks you set on each
            service (free bookings per quarter, a member discount or members-only services). Pro and Team accounts can also manage members
            by hand in the dashboard. Each member object has <code>id</code>, <code>email</code>, <code>name</code>, <code>externalId</code>,{" "}
            <code>active</code>, <code>bookingUrl</code>, <code>createdAt</code> and <code>updatedAt</code>.
          </p>
          <Endpoint method="POST" path="/api/v1/members">
            <p>Adds a member, or updates the member with that email. Body: <code>email</code> and <code>name</code> (required), <code>externalId</code> (your own ID) and <code>active</code>. Returns 201 when created and 200 when updated, with the member. The booking link stays the same on update.</p>
            <Code>{`curl -X POST ${api}/members \\
  -H "Authorization: Bearer $CALBUZ_KEY" -H "Content-Type: application/json" \\
  -d '{"email":"sam@example.com","name":"Sam Lee","externalId":"member-1042"}'`}</Code>
          </Endpoint>
          <Endpoint method="GET" path="/api/v1/members">
            <p>Lists members, 100 per page, with <code>next</code> for <code>?after=</code>. Filter with <code>?email=</code> or <code>?external_id=</code>.</p>
          </Endpoint>
          <Endpoint method="GET" path="/api/v1/members/{id}">
            <p>One member.</p>
          </Endpoint>
          <Endpoint method="PATCH" path="/api/v1/members/{id}">
            <p>Changes <code>name</code>, <code>email</code>, <code>externalId</code> or <code>active</code>. Send <code>{`{"active": false}`}</code> when a membership ends: the member&rsquo;s link stops working at once and their perks stop.</p>
          </Endpoint>
          <Endpoint method="DELETE" path="/api/v1/members/{id}">
            <p>Removes the member. Returns 204. Their past bookings stay.</p>
          </Endpoint>
        </Section>

        <Section id="webhooks" title="Booking webhooks" plan="Pro and Team">
          <p className="text-muted">
            Connect a Zapier Catch Hook, Make, n8n Cloud or Pipedream webhook in Automations. CalBuz sends a POST for every new, moved,
            approved or cancelled booking. The event is <code>booking.confirmed</code>, <code>booking.pending_approval</code> or{" "}
            <code>booking.cancelled</code>. Client contact details are not sent.
          </p>
          <Code>{`POST <your webhook URL>
Content-Type: application/json
X-CalBuz-Timestamp: 1798059588628
X-CalBuz-Signature: <hex HMAC-SHA256>

{ "event": "booking.confirmed",
  "booking": { "id": "…", "code": 1024, "serviceId": "…",
    "start": "2026-12-28T10:00:00.000Z", "end": "2026-12-28T10:30:00.000Z",
    "status": "confirmed" } }`}</Code>
          <p className="text-muted">
            To check a delivery came from CalBuz, compute HMAC-SHA256 of the timestamp, a dot and the raw body, using your signing secret
            from Automations, and compare it with <code>X-CalBuz-Signature</code>. Saving the webhook again replaces the secret.
          </p>
          <Code>{`signature = hex(hmac_sha256(secret, timestamp + "." + rawBody))`}</Code>
        </Section>

        <Section id="mcp" title="MCP server for ChatGPT and Claude" plan="All plans">
          <p className="text-muted">
            CalBuz runs a remote MCP server (Streamable HTTP) at <code>{siteUrl("/api/mcp")}</code>. Without authentication it offers{" "}
            <code>list_services</code>, <code>get_availability</code> and <code>prepare_booking</code> for any public booking page; the
            client still confirms on CalBuz. With a Pro or Team API key in the Authorization header it also offers <code>list_bookings</code>{" "}
            for your workspace. <Link href="/help/mcp" className="font-semibold text-brand">Setup guide</Link>.
          </p>
        </Section>

        <Section id="errors" title="Errors">
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li><code>401 unauthorized</code>: the key is missing, wrong or revoked, or the workspace isn&rsquo;t on Pro or Team.</li>
            <li><code>403 team_plan_required</code>: the Members API needs the Team plan.</li>
            <li><code>400 invalid</code> or <code>invalid_cursor</code>: the body or <code>after</code> value isn&rsquo;t valid; <code>issues</code> lists what to fix.</li>
            <li><code>404 not_found</code>, <code>409 email_taken</code> or <code>member_limit</code>.</li>
          </ul>
          <p className="text-muted">
            Questions? <Link href="/support" className="font-semibold text-brand">Contact support</Link>.
          </p>
        </Section>
      </div>
    </div>
  );
}
