import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { CalendarDays, CheckCircle2, CircleDashed, Globe, Image as ImageIcon, LayoutDashboard, Mail, MonitorSmartphone, Send, type LucideIcon } from "lucide-react";
import { PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import type { Business } from "@/db/schema";
import { hasPro, hasTeam, onTrial, upgradeUrl } from "@/lib/access";
import { liveDomain } from "@/lib/white-label";
import { requireBusiness } from "@/server/auth";
import { brandImagePath } from "@/server/client-metadata";
import { domainTarget } from "@/server/domains";
import { bookingPageUrl } from "@/server/messages";
import { removeDomain } from "./actions";
import { DashboardForm } from "./dashboard-form";
import { CheckDomainButton, DomainForm } from "./forms";

export const metadata: Metadata = { title: "White label" };

type Item = { icon: LucideIcon; title: string; text: string; on: boolean; href?: string; action?: string };

function items(b: Business): Item[] {
  const domain = liveDomain(b);
  const sender = hasTeam(b) && b.senderEmail && b.senderVerifiedAt ? b.senderEmail : null;
  return [
    { icon: MonitorSmartphone, title: "Booking pages", on: true, text: "No CalBuz badge. Your name and icon show in the browser tab and on the home screen." },
    { icon: ImageIcon, title: "Link previews", on: true, text: "A picture with your name, logo and colour when your link is shared on WhatsApp, Facebook or in messages." },
    {
      icon: Mail, title: "Emails to clients", on: true,
      text: onTrial(b)
        ? "Your name, logo and colour. During the free month, one small line at the bottom says the email was sent by CalBuz. It goes when you subscribe."
        : `Your name, logo and colour, sent as “${sender ? b.senderName || b.name : b.name}”, with no mention of CalBuz.`,
    },
    { icon: CalendarDays, title: "Calendar files", on: true, text: "The event clients add to their calendar carries only your name." },
    {
      icon: Globe, title: "Your own booking domain", on: !!domain, href: "#domain", action: domain ? undefined : "Set up",
      text: domain ? `Links to clients use ${domain}.` : "Use an address like book.yourbusiness.com. Until then, links show calbuz.com.",
    },
    {
      icon: Send, title: "Your own sending address", on: !!sender, href: "/app/settings/email", action: sender ? undefined : hasTeam(b) ? "Set up" : "On Team",
      text: sender ? `Emails come from ${sender}.` : "Emails show your name, sent from a shared calbuz.com address. On Team, they come from your own address.",
    },
    {
      icon: LayoutDashboard, title: "Your dashboard", on: b.dashboardBrand, href: hasTeam(b) ? "#dashboard" : upgradeUrl("team"), action: b.dashboardBrand ? undefined : hasTeam(b) ? "Set up" : "On Team",
      text: b.dashboardBrand ? "You and your staff see your logo, name and colour." : "On Team, you and your staff can see your logo, name and colour here instead of CalBuz’s.",
    },
  ];
}

function Checklist({ list }: { list: Item[] }) {
  return (
    <ul className="divide-y divide-line" data-testid="white-label-list">
      {list.map(({ icon: Icon, title, text, on, href, action }) => (
        <li key={title} className="flex items-start gap-3 py-3.5">
          <span className="rounded-[10px] bg-tint p-2 text-brand"><Icon size={18} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{title}</p>
            <p className="text-sm text-muted">{text}</p>
          </div>
          {on ? (
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-success"><CheckCircle2 size={16} aria-hidden /> On</span>
          ) : action && href ? (
            <Link href={href} className="btn-secondary btn-sm shrink-0">{action}</Link>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function Preview({ b }: { b: Business }) {
  return (
    <section className="card p-5" data-testid="white-label-preview">
      <h2 className="font-bold">How your link looks when shared</h2>
      <p className="mb-4 text-sm text-muted">
        Made from your name, logo and brand colour. Change them under <Link href="/app/settings" className="font-semibold text-brand">Business</Link> and{" "}
        <Link href="/app/settings/booking-page" className="font-semibold text-brand">Booking page</Link>. Apps you&rsquo;ve shared the link in before may show the old picture for a few days.
      </p>
      <div className="max-w-sm overflow-hidden rounded-[16px] border border-line">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={brandImagePath(b, "share")} alt={`Link preview for ${b.name}`} width={1200} height={630} className="block h-auto w-full bg-canvas" />
        <div className="flex items-center gap-3 p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={brandImagePath(b, "icon")} alt="" width={32} height={32} className="size-8 rounded-[8px]" />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">Book a time with {b.name}</p>
            <p className="truncate text-xs text-muted">{bookingPageUrl(b).replace(/^https?:\/\//, "")}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function DomainCard({ b }: { b: Business }) {
  const live = liveDomain(b);
  return (
    <section className="card scroll-mt-24 p-5" id="domain" data-testid="domain-card">
      <h2 className="font-bold">Your own booking domain</h2>
      <p className="mb-4 text-sm text-muted">Clients book at an address like book.yourbusiness.com. Your CalBuz link keeps working too.</p>
      {b.customDomain ? (
        <div className="space-y-4">
          <p className="flex items-start gap-2 text-sm font-semibold" data-testid="domain-status" data-live={live ? "1" : "0"}>
            {live ? <CheckCircle2 size={18} className="mt-px shrink-0 text-success" /> : <CircleDashed size={18} className="mt-px shrink-0 text-muted" />}
            {live ? (
              <span>{b.customDomain} is live. Emails, calendar files and the links you copy use it.</span>
            ) : (
              <span>
                {b.customDomain} is yours, and we&rsquo;re connecting it. We&rsquo;ll email you when it&rsquo;s live. Keep both DNS records in place; until
                then, links use your CalBuz address.
              </span>
            )}
          </p>
          <CheckDomainButton>
            <form action={removeDomain}><button className="btn-ghost btn-sm text-alert">Disconnect domain</button></form>
          </CheckDomainButton>
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-brand">DNS records, or use a different domain</summary>
            <div className="mt-4"><DomainForm initial={b.customDomain} challenge={b.domainChallenge ?? ""} target={domainTarget()} /></div>
          </details>
        </div>
      ) : (
        <DomainForm initial="" challenge={b.domainChallenge ?? ""} target={domainTarget()} />
      )}
    </section>
  );
}

function DashboardCard({ b }: { b: Business }) {
  return (
    <section className="card scroll-mt-24 p-5" id="dashboard" data-testid="dashboard-card">
      <h2 className="font-bold">Your brand in the dashboard</h2>
      <p className="mb-4 max-w-2xl text-sm text-muted">
        Your logo, name and colour replace CalBuz&rsquo;s in the menu, on buttons and in the browser tab, for you and for staff who open their
        schedule. The login page, the phone app&rsquo;s icon, billing, help and emails to you still say CalBuz.
        {b.logoId ? null : <> You haven&rsquo;t added a logo, so your initials show. <Link href="/app/settings" className="font-semibold text-brand">Add a logo</Link></>}
      </p>
      <DashboardForm on={b.dashboardBrand} />
    </section>
  );
}

async function WhiteLabel() {
  const { business: b } = await requireBusiness();
  if (!hasPro(b))
    return (
      <div className="space-y-6">
        <PlanLock feature="White label: your brand everywhere, none of ours" />
        <section className="card p-5">
          <h2 className="font-bold">What changes for your clients</h2>
          <Checklist list={items(b).map((i) => ({ ...i, on: false, action: undefined }))} />
        </section>
        {b.customDomain ? (
          <section className="card flex flex-wrap items-center gap-3 p-5">
            <p className="min-w-0 flex-1 text-sm text-muted">{b.customDomain} is still connected. Links to it send clients to your CalBuz page.</p>
            <form action={removeDomain}><button className="btn-ghost btn-sm text-alert">Disconnect domain</button></form>
          </section>
        ) : null}
      </div>
    );
  return (
    <div className="space-y-6">
      <section className="card p-5">
        <h2 className="font-bold">Your clients see your brand, not ours</h2>
        <p className="text-sm text-muted">White label is on for {b.name}. This is what it covers.</p>
        <Checklist list={items(b)} />
      </section>
      {hasTeam(b) ? <DashboardCard b={b} /> : null}
      <Preview b={b} />
      <DomainCard b={b} />
    </div>
  );
}

export default function WhiteLabelPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <WhiteLabel />
    </Suspense>
  );
}
