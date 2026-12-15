import Link from "next/link";
import { Suspense } from "react";
import { hasPro } from "@/lib/access";
import { requireBusiness } from "@/server/auth";
import { PlanLock } from "@/components/plan-lock";
import { senderStatus } from "@/server/whatsapp";
import { businessSender } from "@/server/whatsapp-connect";
import { ToolForm } from "./form";
import { COLORS } from "./colors";

function AutomationsLink() {
  return (
    <section className="card space-y-2 p-5">
      <h2 className="font-bold">AI agents, API and webhooks</h2>
      <p className="text-sm text-muted">Connecting Claude or ChatGPT, API keys and Zapier or Make webhooks are under Automations.</p>
      <Link href="/app/automations" className="inline-block text-sm font-bold text-brand hover:underline">Open Automations →</Link>
    </section>
  );
}

async function Tools() {
  const { business: b } = await requireBusiness();
  if (!hasPro(b))
    return (
      <div className="space-y-3">
        <PlanLock feature="Branding, analytics and custom domain" />
        <AutomationsLink />
        {b.customDomain && <ToolForm tool="remove-domain" label="Remove domain" />}
      </div>
    );
  const ready = !!(await businessSender(b.id)) || (senderStatus().mode !== "missing" && b.reminderCredits > 0);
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
      <section className="card space-y-3 p-5" data-testid="analytics-settings">
        <h2>Google Analytics and Ads</h2>
        <p>
          Add your Google tag to your booking pages. CalBuz sends a <code>page_view</code> for each page and a{" "}
          <code>generate_lead</code> event when someone books, so you can mark it as a conversion. Mention Google
          Analytics in your own privacy notice.
        </p>
        <p>For Google Ads, add your conversion label after a slash, like AW-123456789/AbCdEfGh.</p>
        <ToolForm tool="analytics" label="Save tag">
          <input
            className="field"
            name="gaId"
            aria-label="Google tag ID"
            maxLength={70}
            defaultValue={b.gaMeasurementId ?? ""}
            placeholder="G-XXXXXXXXXX or AW-XXXXXXXXX"
          />
        </ToolForm>
      </section>
      <section className="card space-y-3 p-5" data-testid="pixel-settings">
        <h2>Meta Pixel (Facebook and Instagram ads)</h2>
        <p>
          Add your Meta Pixel to your booking pages. CalBuz sends a <code>PageView</code> for each page and{" "}
          <code>Schedule</code> and <code>Lead</code> events when someone books, with the price but never the client&apos;s
          details. Mention Meta in your own privacy notice.
        </p>
        <ToolForm tool="pixel" label="Save pixel">
          <input
            className="field"
            name="pixelId"
            aria-label="Meta Pixel ID"
            inputMode="numeric"
            maxLength={24}
            defaultValue={b.metaPixelId ?? ""}
            placeholder="123456789012345"
          />
        </ToolForm>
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
        {!ready && <p>Connect your WhatsApp Business number in Integrations, or contact support for credits. Manual WhatsApp links stay free.</p>}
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
      <AutomationsLink />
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
