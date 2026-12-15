import { enabledConnections, hasPro, hasTeam, upgradeUrl } from "@/lib/access";
import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Calendar, Code2, Contact, CreditCard, HandCoins, Mail, MailPlus, MessagesSquare, Trash2, Video, Wallet, type LucideIcon } from "lucide-react";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { BrandTile, type Brand } from "@/components/brand-logo";
import { requireBusiness } from "@/server/auth";
import { activeStaff } from "../services/load";
import { missingSetup, PROVIDERS, type OAuthProvider } from "@/server/integrations/providers";
import { connectionsFor } from "@/server/integrations/sync";
import { PAYPAL_CURRENCIES } from "@/lib/money";
import { stripeMissingSetup } from "@/server/payments/stripe";
import { ConnectionRow } from "./connection-row";
import { ConfirmButton } from "@/components/confirm-button";
import { displayValue, isMethodKind, KIND_INFO, kindsFor, MAX_METHODS } from "@/lib/payment-methods";
import { listMethods } from "@/server/payments/manual";
import { paypalMissingSetup } from "@/server/payments";
import { PlanLock } from "@/components/plan-lock";
import { disconnect, removePaymentMethod } from "./actions";
import { AddPaymentMethod } from "./payment-methods";
import { signupSetup } from "@/server/whatsapp-connect";
import { WhatsAppConnect } from "./whatsapp-connect";
import { KeyedAppForm } from "./keyed-app-form";
import { refreshWhatsApp } from "./actions";

export const metadata: Metadata = { title: "Integrations" };

type App = {
  name: string;
  body: string;
  icon: LucideIcon | "whatsapp";
  /** Official logos, shown instead of the icon. */
  brands?: Brand[];
  tint: string;
  status: "on" | "setup" | "coming" | "broken" | "unavailable" | "pending";
  href?: string;
  action?: string;
  /** Connected with OAuth from this page. */
  provider?: OAuthProvider;
  /** Connected through Stripe's onboarding. */
  stripe?: boolean;
  /** The business's own number, connected with Meta's Embedded Signup. */
  whatsappOwn?: boolean;
  /** Connected by pasting a webhook URL or API key. */
  keyed?: "team_chat" | "hubspot" | "mailchimp";
  /** Why it can't be used, shown under the description. */
  note?: string;
};

const FLASH_ERRORS: Record<string, string> = {
  calendar_limit: "Free includes one calendar. Disconnect your current calendar first or upgrade to Pro.",
  cancelled: "Connection cancelled.",
  expired: "That took too long or came from another window. Please try again.",
  failed: "The connection didn't go through. Please try again.",
  setup: "This integration isn't set up on the server yet.",
  country: "Stripe doesn't offer accounts in your business's country yet. PayPal may work instead.",
};

async function Apps({ searchParams }: { searchParams: PageProps<"/app/integrations">["searchParams"] }) {
  const { business } = await requireBusiness();
  const sp = await searchParams;
  const emailOn = Boolean(process.env.SMTP_URL);
  const [all, team, methods] = await Promise.all([connectionsFor(business.id), hasTeam(business) ? activeStaff(business.id) : [], hasPro(business) ? listMethods(business.id) : []]);
  const conns = enabledConnections(business, all);
  const paused = all.filter((c) => !conns.includes(c));
  const limited = !hasPro(business) && conns.length > 0;
  const providerStatus = (p: OAuthProvider): App["status"] => {
    const mine = conns.filter((c) => c.provider === p);
    if (mine.some((c) => c.status !== "active")) return "broken";
    if (mine.length) return "on";
    return missingSetup(PROVIDERS[p]).length ? "unavailable" : "setup";
  };
  const names: Record<string, string> = { stripe: "Stripe", whatsapp: "WhatsApp Business", team_chat: "Team chat", hubspot: "HubSpot", mailchimp: "Mailchimp" };
  const keyedStatus = (p: "team_chat" | "hubspot" | "mailchimp"): App["status"] => {
    const c = conns.find((x) => x.provider === p);
    return c ? (c.lastError ? "broken" : "on") : "setup";
  };
  for (const p of Object.values(PROVIDERS)) names[p.slug] = p.name;
  const flashSlug = [sp.connected, sp.provider, sp.pending].find((v): v is string => typeof v === "string" && v in names);
  const flashProvider = flashSlug ? { name: names[flashSlug] } : undefined;
  const stripeConn = conns.find((c) => c.provider === "stripe");
  const stripeStatus: App["status"] = stripeConn
    ? stripeConn.status === "active"
      ? "on"
      : stripeConn.status === "pending"
        ? "pending"
        : "broken"
    : stripeMissingSetup().length
      ? "coming"
      : "setup";
  const waConn = conns.find((c) => c.provider === "whatsapp");
  const waSetup = signupSetup();
  const waStatus: App["status"] = waConn ? (waConn.status === "active" ? "on" : "broken") : waSetup.missing.length ? "unavailable" : "setup";
  const paypalCurrencyOk = PAYPAL_CURRENCIES.has(business.currency.toUpperCase());
  // Checkout inside CalBuz needs platform keys; until they're set the cards say "Coming soon".
  const paypalComing = paypalMissingSetup().length > 0 && !conns.some((c) => c.provider === "paypal");
  const comingNote = "Until then, add your own payment links and accounts above.";

  const groups: { title: string; apps: App[] }[] = [
    {
      title: "Messaging",
      apps: [
        {
          name: "WhatsApp",
          brands: ["whatsapp"],
          body: "Confirmations, reminders and rebook nudges sent in one tap from your own WhatsApp. No message fees.",
          icon: "whatsapp",
          tint: "bg-whatsapp/15 text-[#128C4A]",
          status: business.whatsappNumber ? "on" : "setup",
          href: "/app/settings",
          action: business.whatsappNumber ? "Settings" : "Add your number",
        },
        // Hidden until Meta's Tech Provider keys are set (docs/whatsapp-connect.md).
        ...(waConn || !waSetup.missing.length ? [{
          name: "WhatsApp Business app",
          brands: ["whatsapp"],
          body: "Automatic queue tickets, turn alerts, follow-ups and reminders sent from your own number. Connect by scanning a QR code with the WhatsApp Business app. You keep chatting in the app as usual.",
          icon: "whatsapp",
          tint: "bg-whatsapp/15 text-[#128C4A]",
          status: hasPro(business) ? waStatus : "unavailable",
          whatsappOwn: hasPro(business),
          note: hasPro(business) ? undefined : "Available on Pro and Team.",
        } satisfies App] : []),
        {
          name: "Email",
          body: "Booking confirmations with a calendar invite, and a reminder the day before.",
          icon: Mail,
          tint: "bg-tint text-brand",
          status: emailOn ? "on" : "setup",
          href: "/app/settings/messages",
          action: hasPro(business) ? "Messages" : "Custom messages · Pro",
        },
      ],
    },
    {
      title: "Team chat",
      apps: [
        {
          name: "Slack, Teams or Google Chat",
          brands: ["slack", "microsoft-teams", "google-chat"],
          body: "Post a message to a channel for every new, moved or cancelled booking, with a link to it in CalBuz.",
          icon: MessagesSquare,
          tint: "bg-[#f4ede8] text-[#4a154b]",
          status: keyedStatus("team_chat"),
          keyed: "team_chat",
        },
      ],
    },
    {
      title: "CRM and email marketing",
      apps: [
        {
          name: "HubSpot",
          brands: ["hubspot"],
          body: "Each client with an email becomes a HubSpot contact, and each visit a meeting on their record, updated when it moves or is cancelled.",
          icon: Contact,
          tint: "bg-[#fff1ec] text-[#ff7a59]",
          status: keyedStatus("hubspot"),
          keyed: "hubspot",
        },
        {
          name: "Mailchimp",
          brands: ["mailchimp"],
          body: "Clients with an email join your Mailchimp audience, tagged CalBuz and with the service they booked. They're added as clients, not as marketing subscribers.",
          icon: MailPlus,
          tint: "bg-[#fff8db] text-[#241c15]",
          status: keyedStatus("mailchimp"),
          keyed: "mailchimp",
        },
      ],
    },
    {
      title: "Your website",
      apps: [
        {
          name: "Website embed",
          body: "Put your booking page on your own site, add a Book now button, or a link in your email signature.",
          icon: Code2,
          tint: "bg-ink/10 text-ink",
          status: "on",
          href: "/app/settings/share",
          action: "Get the code",
        },
      ],
    },
    {
      title: "Calendars and video",
      apps: [
        {
          name: "Google Calendar",
          brands: ["google-calendar", "google-meet"],
          body: "Busy times block booking slots, and confirmed bookings are added to your calendar, with a Meet link for Google Meet services.",
          icon: Calendar,
          tint: "bg-[#e8f0fe] text-[#1a73e8]",
          status: providerStatus("google_calendar"),
          provider: "google_calendar",
        },
        {
          name: "Outlook Calendar",
          brands: ["outlook", "microsoft-teams"],
          body: "Busy times block booking slots, and confirmed bookings are added to your Outlook or Microsoft 365 calendar.",
          icon: Calendar,
          tint: "bg-[#e5f1fb] text-[#0f6cbd]",
          status: providerStatus("outlook_calendar"),
          provider: "outlook_calendar",
        },
        {
          name: "Zoom",
          brands: ["zoom"],
          body: "Create a unique Zoom meeting for every booking of a Zoom service. The link goes in the confirmation.",
          icon: Video,
          tint: "bg-[#e8efff] text-[#0b5cff]",
          status: providerStatus("zoom"),
          provider: "zoom",
        },
      ],
    },
    {
      title: "Payments",
      apps: [
        {
          name: "Stripe",
          brands: ["stripe"],
          body: "Clients pay deposits and prices by card (and Apple Pay or Google Pay) on their booking page. Money goes straight to your Stripe account.",
          icon: CreditCard,
          tint: "bg-[#efedff] text-[#635bff]",
          status: stripeStatus,
          stripe: stripeStatus !== "coming",
          note: stripeStatus === "coming" ? comingNote : undefined,
        },
        {
          name: "PayPal",
          brands: ["paypal"],
          body: "Clients pay deposits and prices with PayPal on their booking page. Money goes straight to your PayPal account.",
          icon: Wallet,
          tint: "bg-[#e9f2fb] text-[#003087]",
          status: paypalComing ? "coming" : paypalCurrencyOk ? providerStatus("paypal") : "unavailable",
          provider: paypalCurrencyOk && !paypalComing ? "paypal" : undefined,
          note: paypalComing
            ? comingNote
            : paypalCurrencyOk
              ? undefined
              : `PayPal doesn't take payments in ${business.currency}, your business's currency.`,
        },
      ],
    },
  ];

  return (
    <div className="space-y-8">
      {sp.connected && flashProvider ? (
        <p role="status" className="rounded-[12px] border border-success/40 bg-success/10 p-3 text-sm font-semibold">
          {flashProvider.name} is connected.
        </p>
      ) : null}
      {sp.pending === "stripe" ? (
        <p role="status" className="rounded-[12px] border border-accent/50 bg-accent/10 p-3 text-sm">
          <span className="font-semibold">Stripe needs a few more details</span> before you can take payments. Use{" "}
          <span className="font-semibold">Finish Stripe setup</span> below whenever you&apos;re ready.
        </p>
      ) : null}
      {typeof sp.error === "string" && FLASH_ERRORS[sp.error] ? (
        <p role="alert" className="rounded-[12px] border border-alert/40 bg-alert/5 p-3 text-sm">
          <span className="font-semibold">{flashProvider ? `${flashProvider.name}: ` : ""}</span>
          {FLASH_ERRORS[sp.error]}
          {typeof sp.code === "string" ? <span className="font-mono text-muted"> ({sp.code.slice(0, 40)})</span> : null}
        </p>
      ) : null}
      {paused.map((c) => (
        <form key={c.id} action={disconnect.bind(null, c.id)} className="card flex items-center justify-between gap-4 p-4">
          <span>{names[c.provider] ?? c.provider} · Paused</span>
          <button className="btn-secondary btn-sm">Disconnect</button>
        </form>
      ))}
      {groups.map((g) => !hasPro(business) && g.title !== "Messaging" && g.title !== "Calendars and video" ? (
        <PlanLock key={g.title} feature={g.title === "Your website" ? "Website embeds" : g.title} />
      ) : (
        <section key={g.title}>
          <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.08em] text-muted">{g.title}</h2>
          {g.title === "Calendars and video" && !hasPro(business) && (
            <p className="mb-4 text-sm text-muted">Free includes one Google or Outlook calendar. Choose Google to generate Meet links. {limited && "Disconnect your calendar to switch."} <Link className="font-semibold text-brand" href={upgradeUrl()}>Get more calendars with Pro</Link></p>
          )}
          {g.title === "Payments" ? <DirectPayments methods={methods} country={business.country} /> : null}
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {g.apps.map((a) => a.provider === "zoom" && !hasPro(business) ? (
              <li key={a.name}><PlanLock feature="Zoom" /></li>
            ) : (
              <li key={a.name} className="flex flex-col rounded-[16px] border border-line bg-surface p-5">
                <div className="flex items-start justify-between gap-3">
                  {a.brands ? (
                    <BrandTile brands={a.brands} />
                  ) : (
                    <span className={`inline-flex size-11 items-center justify-center rounded-[12px] ${a.tint}`}>
                      {a.icon === "whatsapp" ? <WhatsAppIcon size={22} /> : <a.icon size={21} />}
                    </span>
                  )}
                  {a.status === "on" ? (
                    <span className="badge bg-success/10 text-success">In use</span>
                  ) : a.status === "broken" ? (
                    <span className="badge bg-alert/10 text-alert">Needs attention</span>
                  ) : a.status === "setup" ? (
                    <span className="badge bg-accent/20 text-ink">{a.provider || a.whatsappOwn ? "Not connected" : "Needs setup"}</span>
                  ) : a.status === "pending" ? (
                    <span className="badge bg-accent/20 text-ink">Finish setup</span>
                  ) : a.status === "unavailable" ? (
                    <span className="badge bg-canvas text-muted">Setup required</span>
                  ) : (
                    <span className="badge bg-canvas text-muted">Coming soon</span>
                  )}
                </div>
                <h3 className="mt-4 font-bold text-ink">{a.name}</h3>
                <p className="mt-1 flex-1 text-sm leading-relaxed text-muted">{a.body}</p>
                {a.provider === "zoom" && (
                  <Link href="/integrations/zoom" className="mt-2 text-sm font-semibold text-brand">Zoom setup guide</Link>
                )}
                {a.note ? <p className="mt-2 text-sm text-muted">{a.note}</p> : null}
                {a.href ? (
                  <Link href={a.href} className="btn-secondary btn-sm mt-4 self-start">
                    {a.action}
                  </Link>
                ) : null}
                {a.provider ? <ProviderControls limited={limited} provider={a.provider} conns={conns} team={team} /> : null}
                {a.stripe ? <StripeControls conn={stripeConn} /> : null}
                {a.whatsappOwn ? <WhatsAppControls conn={waConn} setup={waSetup} /> : null}
                {a.keyed ? <KeyedControls app={a.keyed} conn={conns.find((c) => c.provider === a.keyed)} /> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!emailOn ? (
        <p className="text-sm text-muted">
          Email needs a mail server: set <code className="rounded bg-surface px-1">SMTP_URL</code> and{" "}
          <code className="rounded bg-surface px-1">MAIL_FROM</code> where CalBuz is hosted. Until then emails are only
          logged.
        </p>
      ) : null}
    </div>
  );
}

/** The business's own payment links and accounts: clients pay them directly, then tap "I've paid". */
function DirectPayments({ methods, country }: { methods: Awaited<ReturnType<typeof listMethods>>; country: string }) {
  const kinds = kindsFor(country).map((k) => {
    const info = KIND_INFO[k];
    return {
      kind: k,
      name: info.name,
      valueLabel: info.valueLabel,
      placeholder: info.placeholder,
      label: info.needsLabel,
      accountName: !!info.needsAccountName,
    };
  });
  return (
    <div className="mb-4 rounded-[16px] border border-line bg-surface p-5" data-testid="payment-methods">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-success/10 text-success">
          <HandCoins size={21} />
        </span>
        <div className="min-w-0">
          <h3 className="font-bold text-ink">Get paid directly</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Add your own payment links and accounts. Clients who owe a deposit or price see them on their booking page, pay
            you directly and tap “I’ve paid”. You confirm once the money is in your account. CalBuz never touches the money.
          </p>
        </div>
      </div>
      {methods.length ? (
        <ul className="mt-4 divide-y divide-line rounded-[12px] border border-line">
          {methods.map((m) => {
            const kind = isMethodKind(m.kind) ? m.kind : "link";
            return (
              <li key={m.id} className="flex items-center gap-3 px-3 py-2.5 text-sm" data-testid="method">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {m.label}
                    {m.label !== KIND_INFO[kind].name ? <span className="font-normal text-muted"> · {KIND_INFO[kind].name}</span> : null}
                  </p>
                  <p className="truncate font-mono text-[13px] text-muted">
                    {displayValue(kind, m.value)}
                    {m.accountName ? <span className="font-sans"> · {m.accountName}</span> : null}
                  </p>
                </div>
                <form action={removePaymentMethod.bind(null, m.id)}>
                  <ConfirmButton message={`Remove ${m.label}? Clients won't see it any more.`} className="btn-ghost btn-sm text-muted hover:text-alert">
                    <Trash2 size={15} /> <span className="sr-only sm:not-sr-only">Remove</span>
                  </ConfirmButton>
                </form>
              </li>
            );
          })}
        </ul>
      ) : null}
      <AddPaymentMethod kinds={kinds} full={methods.length >= MAX_METHODS} />
    </div>
  );
}

function ProviderControls({
  limited,
  provider,
  conns,
  team,
}: {
  limited: boolean;
  provider: OAuthProvider;
  conns: Awaited<ReturnType<typeof connectionsFor>>;
  team: { id: string; name: string }[];
}) {
  const p = PROVIDERS[provider];
  const mine = conns.filter((c) => c.provider === provider);
  const missing = missingSetup(p);
  const connectHref = `/api/integrations/${p.slug}/start`;
  const calendar = p.kind === "calendar";
  return (
    <div>
      {mine.map((c) => (
        <ConnectionRow
          key={c.id}
          calendar={calendar}
          team={team}
          reconnectHref={connectHref}
          conn={{
            id: c.id,
            provider: c.provider,
            accountLabel: c.accountLabel,
            staffId: c.staffId,
            checkConflicts: c.settings.checkConflicts !== false,
            addEvents: c.settings.addEvents !== false,
            broken: c.status === "error",
            pending: false,
            lastError: c.lastError,
          }}
        />
      ))}
      {limited ? (mine.length ? null : <Link href={upgradeUrl()} className="btn-secondary btn-sm mt-4">More calendars · Pro</Link>) : missing.length ? (
        <p className="mt-3 text-xs text-muted">This connection is not configured yet.</p>
      ) : calendar || mine.length === 0 ? (
        // A plain link: the connect route answers with a redirect to the provider.
        <a href={connectHref} className={`${mine.length ? "btn-ghost" : "btn-primary"} btn-sm mt-4 inline-flex`}>
          {mine.length ? `Connect another ${p.name}` : `Connect ${p.name}`}
        </a>
      ) : null}
    </div>
  );
}

const KEYED_FORMS = {
  team_chat: {
    label: "Connect channel",
    fields: [{ name: "url", label: "Incoming webhook URL", placeholder: "https://hooks.slack.com/services/…", secret: true }],
    help: "Slack: create an Incoming Webhook for the channel. Teams: add the workflow “Post to a channel when a webhook request is received”. Google Chat: Apps & integrations → Webhooks.",
  },
  hubspot: {
    label: "Connect HubSpot",
    fields: [{ name: "token", label: "HubSpot private app token", placeholder: "pat-…", secret: true }],
    help: "In HubSpot: Settings → Integrations → Private apps → Create, with the contacts read and write scopes. Free HubSpot works.",
  },
  mailchimp: {
    label: "Connect Mailchimp",
    fields: [
      { name: "token", label: "Mailchimp API key", placeholder: "…-us21", secret: true },
      { name: "listId", label: "Mailchimp audience ID", placeholder: "a1b2c3d4e5" },
    ],
    help: "In Mailchimp: Profile → Extras → API keys, and Audience → Settings for the audience ID. Free Mailchimp works.",
  },
} as const;

function KeyedControls({ app, conn }: { app: "team_chat" | "hubspot" | "mailchimp"; conn: Awaited<ReturnType<typeof connectionsFor>>[number] | undefined }) {
  const form = KEYED_FORMS[app];
  if (conn) {
    return (
      <div className="mt-4 space-y-2 text-sm" data-testid={`app-${app}`}>
        <p className="font-semibold text-ink">{conn.accountLabel}</p>
        {conn.lastError ? <p className="text-alert">The last update didn&apos;t go through ({conn.lastError}). Check the key or URL and connect again.</p> : null}
        <form action={disconnect.bind(null, conn.id)}>
          <ConfirmButton message={`Disconnect ${conn.accountLabel}?`} className="btn-ghost btn-sm text-muted hover:text-alert">
            Disconnect
          </ConfirmButton>
        </form>
      </div>
    );
  }
  return (
    <>
      <KeyedAppForm app={app} fields={[...form.fields]} label={form.label} />
      <p className="mt-2 text-xs text-muted">{form.help}</p>
    </>
  );
}

function WhatsAppControls({
  conn,
  setup,
}: {
  conn: Awaited<ReturnType<typeof connectionsFor>>[number] | undefined;
  setup: ReturnType<typeof signupSetup>;
}) {
  const connect = (label: string) => (
    <WhatsAppConnect appId={setup.appId} configId={setup.configId} version={setup.version} mock={setup.mock} label={label} />
  );
  if (!conn) {
    return setup.missing.length ? (
      <p className="mt-3 text-xs text-muted">This connection is not configured yet.</p>
    ) : (
      <>
        {connect("Connect WhatsApp")}
        <p className="mt-2 text-xs text-muted">
          Needs WhatsApp Business app 2.24.17 or later. Meta charges its own per-message fees to your WhatsApp account.
        </p>
      </>
    );
  }
  const templates = Object.entries(conn.settings.templates ?? {});
  const approved = templates.filter(([, s]) => s === "APPROVED" || s === "EXISTS").length;
  return (
    <div className="mt-4 space-y-3 text-sm" data-testid="wa-own">
      <p className="font-semibold text-ink">{conn.accountLabel}</p>
      {conn.status !== "active" ? (
        <>
          <p className="text-alert">Disconnected in WhatsApp. Messages go from CalBuz&apos;s number until you reconnect.</p>
          {setup.missing.length ? null : connect("Reconnect WhatsApp")}
        </>
      ) : (
        <p className="text-muted">
          {conn.settings.onBizApp ? "Linked to your WhatsApp Business app. " : ""}
          Templates approved: {approved} of {templates.length}.
          {approved < templates.length ? " Messages start once Meta approves them, usually within minutes." : ""}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {conn.status === "active" && approved < templates.length ? (
          <form action={refreshWhatsApp}>
            <button className="btn-secondary btn-sm">Check approval</button>
          </form>
        ) : null}
        <form action={disconnect.bind(null, conn.id)}>
          <ConfirmButton message="Disconnect your WhatsApp number? Automatic messages go from CalBuz's number again." className="btn-ghost btn-sm text-muted hover:text-alert">
            Disconnect
          </ConfirmButton>
        </form>
      </div>
    </div>
  );
}

function StripeControls({ conn }: { conn: Awaited<ReturnType<typeof connectionsFor>>[number] | undefined }) {
  const missing = stripeMissingSetup();
  const href = "/api/payments/stripe/connect";
  if (conn) {
    return (
      <ConnectionRow
        calendar={false}
        team={[]}
        reconnectHref={href}
        conn={{
          id: conn.id,
          provider: conn.provider,
          accountLabel: conn.accountLabel,
          staffId: null,
          checkConflicts: false,
          addEvents: false,
          broken: conn.status === "error",
          pending: conn.status === "pending",
          lastError: conn.lastError,
        }}
      />
    );
  }
  return missing.length ? (
    <p className="mt-3 text-xs text-muted">
      Needs <code className="rounded bg-canvas px-1">{missing.join(", ")}</code> on the server (see docs/payments.md).
    </p>
  ) : (
    // A plain link: the route answers with a redirect to Stripe, so no client navigation or prefetch.
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a href={href} className="btn-primary btn-sm mt-4 inline-flex">
      Connect Stripe
    </a>
  );
}

export default function IntegrationsPage(props: PageProps<"/app/integrations">) {
  return (
    <>
      <PageHeader title="Integrations" subtitle="Connect CalBuz to the tools you already use." />
      <Suspense fallback={<PageSkeleton />}>
        <Apps searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
