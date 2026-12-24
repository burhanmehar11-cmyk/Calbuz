import Link from "next/link";
import { BrandTile, type Brand } from "@/components/brand-logo";
import { JsonLd } from "@/components/landing/json-ld";
import { pageMetadata, siteUrl } from "@/lib/seo";
import { PROVIDERS, missingSetup } from "@/server/integrations/providers";
import { paypalMissingSetup } from "@/server/payments";
import { stripeMissingSetup } from "@/server/payments/stripe";

const description =
  "Every CalBuz integration and the plan that includes it: Google Calendar, Outlook, Google Meet, Microsoft Teams, Zoom, WhatsApp, Slack, HubSpot, Mailchimp, Zapier, Make, n8n, Google Analytics, Meta Pixel, ChatGPT and Claude.";

export const metadata = pageMetadata("/integrations", "CalBuz integrations: calendars, video, messaging, CRM and automation", description);

type Item = { name: string; brands?: Brand[]; plan: string; what: string; href?: string; soon?: boolean };

export default function IntegrationsPage() {
  const groups: { title: string; items: Item[] }[] = [
    {
      title: "Calendars and video",
      items: [
        { name: "Google Calendar", brands: ["google-calendar"], plan: "Free (one calendar); more calendars on Pro", what: "Busy times block booking slots and new bookings are added to your calendar.", href: "/help/calendar-sync", soon: missingSetup(PROVIDERS.google_calendar).length > 0 },
        { name: "Google Meet", brands: ["google-meet"], plan: "Free, with Google Calendar", what: "A Meet link is created for each booking of a Google Meet service." },
        { name: "Outlook and Microsoft 365 Calendar", brands: ["outlook"], plan: "Free (one calendar); more calendars on Pro", what: "Busy times block booking slots and new bookings are added to your calendar.", href: "/help/calendar-sync", soon: missingSetup(PROVIDERS.outlook_calendar).length > 0 },
        { name: "Microsoft Teams meetings", brands: ["microsoft-teams"], plan: "Free, with Outlook Calendar", what: "A Teams meeting link for each booking of a Microsoft Teams service." },
        { name: "Zoom", brands: ["zoom"], plan: "Pro and Team", what: "A unique Zoom meeting for each booking, with the link in the confirmation.", href: "/integrations/zoom", soon: missingSetup(PROVIDERS.zoom).length > 0 },
      ],
    },
    {
      title: "Client messages",
      items: [
        { name: "WhatsApp", brands: ["whatsapp"], plan: "Free (one tap); automatic reminders on Pro", what: "Confirmations and reminders ready to send from your own WhatsApp, in six languages.", href: "/features/whatsapp-reminders" },
        { name: "Email and calendar invites", plan: "Free; your own sender address on Team", what: "Confirmations with an .ics invite, reminders, changes and cancellations.", href: "/features/send-from-your-own-email" },
      ],
    },
    {
      title: "Team chat, CRM and marketing",
      items: [
        { name: "Slack, Microsoft Teams and Google Chat", brands: ["slack", "microsoft-teams", "google-chat"], plan: "Pro and Team", what: "A message in your channel for every new, moved or cancelled booking.", href: "/features/slack-teams-google-chat" },
        { name: "HubSpot", brands: ["hubspot"], plan: "Pro and Team", what: "Clients become contacts and bookings become meetings on their record.", href: "/features/hubspot-integration" },
        { name: "Mailchimp", brands: ["mailchimp"], plan: "Pro and Team", what: "Clients join your audience, tagged with the service they booked.", href: "/features/mailchimp-integration" },
        { name: "Google Analytics", brands: ["google-analytics"], plan: "Pro and Team", what: "Booking page views, and a generate_lead event for each completed booking." },
        { name: "Meta Pixel", brands: ["meta"], plan: "Pro and Team", what: "Booking conversions for your Facebook and Instagram ads.", href: "/features/meta-pixel" },
      ],
    },
    {
      title: "Automation, AI and developers",
      items: [
        { name: "Zapier, Make, n8n and Pipedream", brands: ["zapier", "make", "n8n"], plan: "Pro and Team", what: "A signed webhook for every new, moved or cancelled booking.", href: "/developers#webhooks" },
        { name: "ChatGPT and Claude (MCP)", brands: ["openai", "claude"], plan: "Free (public booking pages); reading your schedule on Pro", what: "AI assistants look up services and open times and prepare booking links.", href: "/help/mcp" },
        { name: "Bookings API", plan: "Pro and Team", what: "Read your appointments with an API key.", href: "/developers#bookings" },
        { name: "Members API", plan: "Team", what: "Keep members and their perks in sync with your membership system.", href: "/developers#members" },
        { name: "Website embed", plan: "Pro and Team", what: "Your booking page inside your own website.", href: "/help/appointment-scheduling-website" },
      ],
    },
    {
      title: "Payments",
      items: [
        { name: "Stripe", brands: ["stripe"], plan: "Pro and Team", what: "Card deposits and payments, paid straight to your Stripe account.", soon: stripeMissingSetup().length > 0 },
        { name: "PayPal", brands: ["paypal"], plan: "Pro and Team", what: "Deposits and payments, paid straight to your PayPal account.", soon: paypalMissingSetup().length > 0 },
      ],
    },
  ];
  const all = groups.flatMap((g) => g.items);
  return (
    <div className="mx-auto max-w-5xl px-5 pb-16" data-testid="public-integrations">
      <JsonLd data={{
        "@type": "ItemList",
        name: "CalBuz integrations",
        itemListElement: all.map((i, n) => ({ "@type": "ListItem", position: n + 1, name: i.name, ...(i.href?.startsWith("/") ? { url: siteUrl(i.href) } : {}) })),
      }} />
      <header className="mx-auto max-w-3xl py-12 text-center lg:py-16">
        <p className="eyebrow text-brand">Integrations</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight text-balance sm:text-5xl">Connect CalBuz to the tools you already use</h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-balance text-muted">
          Every integration available today, and the plan that includes it. Items marked coming soon aren&rsquo;t available yet.
        </p>
      </header>
      <div className="space-y-10">
        {groups.map((g) => (
          <section key={g.title}>
            <h2 className="mb-4 text-xl font-bold tracking-tight">{g.title}</h2>
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {g.items.map((i) => (
                <li key={i.name} className="flex flex-wrap items-start gap-4 p-5" data-testid="integration-row">
                  {i.brands ? <BrandTile brands={i.brands} size={40} /> : <span className="grid size-10 place-items-center rounded-xl bg-tint text-sm font-bold text-brand">{i.name.slice(0, 1)}</span>}
                  <div className="min-w-56 flex-1">
                    <h3 className="font-bold text-ink">
                      {i.href ? <Link href={i.href} className="hover:text-brand">{i.name}</Link> : i.name}
                      {i.soon ? <span className="ml-2 rounded-full bg-canvas px-2 py-0.5 text-xs font-bold text-muted">Coming soon</span> : null}
                    </h3>
                    <p className="mt-1 text-sm text-muted">{i.what}</p>
                  </div>
                  <p className="text-sm font-semibold text-ink sm:max-w-60 sm:text-right">{i.plan}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <aside className="mt-14 flex flex-wrap items-center justify-between gap-5 rounded-3xl bg-tint p-8">
        <h2 className="text-2xl font-bold tracking-tight">Building your own integration?</h2>
        <div className="flex flex-wrap gap-3">
          <Link className="btn-primary" href="/developers">API documentation →</Link>
          <Link className="btn-secondary" href="/pricing">Compare plans</Link>
        </div>
      </aside>
    </div>
  );
}
