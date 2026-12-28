import Image from "next/image";
import { BrandTile } from "@/components/brand-logo";
import Link from "next/link";
import { JsonLd } from "@/components/landing/json-ld";
import { pageMetadata, siteUrl } from "@/lib/seo";
import { liveFeatures } from "@/server/site-content";

export const metadata = pageMetadata(
  "/features",
  "Scheduling features: phone app, white label and more",
  "CalBuz features: a phone app with booking alerts, white label pages, booking questions, WhatsApp reminders, routing forms and integrations, plan by plan.",
);

export default function FeaturesPage() {
  const features = liveFeatures();
  return (
    <div className="mx-auto max-w-6xl px-5 pb-16">
      <JsonLd data={{
        "@type": "ItemList",
        name: "CalBuz scheduling features",
        itemListElement: features.map((f, i) => ({ "@type": "ListItem", position: i + 1, name: f.title, url: siteUrl(`/features/${f.slug}`) })),
      }} />
      <header className="mx-auto max-w-3xl py-12 text-center lg:py-16">
        <p className="eyebrow text-brand">CalBuz features</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight text-balance sm:text-6xl">Scheduling features that book the right client</h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-balance text-muted">
          A phone app that tells you when someone books, pages and emails that show only your brand, your own booking questions, WhatsApp reminders and the tools you
          already use. See what each one does and which plan it&rsquo;s on.
        </p>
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
