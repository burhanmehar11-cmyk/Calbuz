import Image from "next/image";
import { BrandTile } from "@/components/brand-logo";
import Link from "next/link";
import { JsonLd } from "@/components/landing/json-ld";
import { features } from "@/lib/features";
import { pageMetadata, siteUrl } from "@/lib/seo";

const description =
  "New in CalBuz: WhatsApp appointment reminders, routing forms, booking page templates, Slack, Microsoft Teams and Google Chat notifications, HubSpot and Mailchimp integrations, and the Meta Pixel. See what each plan includes.";

export const metadata = pageMetadata(
  "/features",
  "Scheduling features: reminders, routing forms and more",
  "CalBuz features: WhatsApp reminders, routing forms, booking page templates, member perks, several brands and integrations, with the plan each is on.",
);

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-16">
      <JsonLd data={{
        "@type": "ItemList",
        name: "CalBuz scheduling features",
        itemListElement: features.map((f, i) => ({ "@type": "ListItem", position: i + 1, name: f.title, url: siteUrl(`/features/${f.slug}`) })),
      }} />
      <header className="mx-auto max-w-3xl py-12 text-center lg:py-16">
        <p className="eyebrow text-brand">New in CalBuz</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight text-balance sm:text-6xl">Scheduling features that book the right client</h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-balance text-muted">{description}</p>
      </header>
      <ul className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((f) => (
          <li key={f.slug}>
            <Link href={`/features/${f.slug}`} className="group block">
              <Image src={f.image} width={1280} height={696} alt="" className="w-full rounded-2xl" sizes="(max-width: 640px) 95vw, 380px" />
              <p className="mt-4 flex items-center gap-2 text-sm font-bold text-brand">{f.brands ? <BrandTile brands={f.brands} size={32} /> : null}{f.plan === "Free" ? "Free on every plan" : `${f.plan} plan`}</p>
              <h2 className="mt-1 text-xl font-bold tracking-tight text-balance group-hover:text-brand">{f.title}</h2>
              <p className="mt-2 leading-relaxed text-muted">{f.description}</p>
            </Link>
          </li>
        ))}
      </ul>
      <aside className="mt-16 flex flex-wrap items-center justify-between gap-5 rounded-3xl bg-tint p-8">
        <h2 className="text-2xl font-bold tracking-tight">See which plan includes each feature</h2>
        <Link className="btn-primary" href="/pricing">Compare plans →</Link>
      </aside>
    </div>
  );
}
