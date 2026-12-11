import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Calendar, Code2, CreditCard, Mail, Video, Wallet, type LucideIcon } from "lucide-react";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { requireBusiness } from "@/server/auth";

export const metadata: Metadata = { title: "Integrations" };

type App = {
  name: string;
  body: string;
  icon: LucideIcon | "whatsapp";
  tint: string;
  status: "on" | "setup" | "coming";
  href?: string;
  action?: string;
};

async function Apps() {
  const { business } = await requireBusiness();
  const emailOn = Boolean(process.env.SMTP_URL);

  const groups: { title: string; apps: App[] }[] = [
    {
      title: "Messaging",
      apps: [
        {
          name: "WhatsApp",
          body: "Confirmations, reminders and rebook nudges sent in one tap from your own WhatsApp. No message fees.",
          icon: "whatsapp",
          tint: "bg-whatsapp/15 text-[#128C4A]",
          status: business.whatsappNumber ? "on" : "setup",
          href: "/app/settings",
          action: business.whatsappNumber ? "Settings" : "Add your number",
        },
        {
          name: "Email",
          body: "Booking confirmations with a calendar invite, and a reminder the day before.",
          icon: Mail,
          tint: "bg-tint text-brand",
          status: emailOn ? "on" : "setup",
          href: "/app/settings/messages",
          action: "Messages",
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
          body: "Check for conflicts and add bookings to your calendar automatically.",
          icon: Calendar,
          tint: "bg-[#e8f0fe] text-[#1a73e8]",
          status: "coming",
        },
        {
          name: "Outlook Calendar",
          body: "Check for conflicts and add bookings to your Outlook calendar.",
          icon: Calendar,
          tint: "bg-[#e5f1fb] text-[#0f6cbd]",
          status: "coming",
        },
        {
          name: "Zoom",
          body: "Create a unique Zoom meeting for every online booking.",
          icon: Video,
          tint: "bg-[#e8efff] text-[#0b5cff]",
          status: "coming",
        },
      ],
    },
    {
      title: "Payments",
      apps: [
        {
          name: "Stripe",
          body: "Take card deposits and full payments online when clients book.",
          icon: CreditCard,
          tint: "bg-[#efedff] text-[#635bff]",
          status: "coming",
        },
        {
          name: "PayPal",
          body: "Let clients pay deposits with PayPal.",
          icon: Wallet,
          tint: "bg-[#e9f2fb] text-[#003087]",
          status: "coming",
        },
      ],
    },
  ];

  return (
    <div className="space-y-8">
      {groups.map((g) => (
        <section key={g.title}>
          <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.08em] text-muted">{g.title}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {g.apps.map((a) => (
              <li key={a.name} className="flex flex-col rounded-[16px] border border-line bg-surface p-5">
                <div className="flex items-start justify-between gap-3">
                  <span className={`inline-flex size-11 items-center justify-center rounded-[12px] ${a.tint}`}>
                    {a.icon === "whatsapp" ? <WhatsAppIcon size={22} /> : <a.icon size={21} />}
                  </span>
                  {a.status === "on" ? (
                    <span className="badge bg-success/10 text-success">In use</span>
                  ) : a.status === "setup" ? (
                    <span className="badge bg-accent/20 text-ink">Needs setup</span>
                  ) : (
                    <span className="badge bg-canvas text-muted">Coming soon</span>
                  )}
                </div>
                <h3 className="mt-4 font-bold text-ink">{a.name}</h3>
                <p className="mt-1 flex-1 text-sm leading-relaxed text-muted">{a.body}</p>
                {a.href ? (
                  <Link href={a.href} className="btn-secondary btn-sm mt-4 self-start">
                    {a.action}
                  </Link>
                ) : null}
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

export default function IntegrationsPage() {
  return (
    <>
      <PageHeader title="Integrations" subtitle="Connect CalBuz to the tools you already use." />
      <Suspense fallback={<PageSkeleton />}>
        <Apps />
      </Suspense>
    </>
  );
}
