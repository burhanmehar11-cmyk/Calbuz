import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { JsonLd } from "@/components/landing/json-ld";
import { pageMetadata, siteUrl } from "@/lib/seo";
import { solutions } from "@/lib/solutions";

const description =
  "Online booking software for salons, clinics, coaches, fitness studios and tutors. See how CalBuz fits your business, with the features each plan includes.";

export const metadata = pageMetadata("/solutions", "Appointment booking software for every service business", description);

export default function SolutionsPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 pt-14 pb-20">
      <JsonLd data={{
        "@type": "ItemList",
        name: "CalBuz solutions",
        itemListElement: solutions.map((s, i) => ({ "@type": "ListItem", position: i + 1, url: siteUrl(`/solutions/${s.slug}`), name: s.title })),
      }} />
      <header className="mx-auto mb-12 max-w-3xl text-center">
        <p className="eyebrow text-brand">Solutions</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight text-balance sm:text-6xl">Appointment booking software for every service business</h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-balance text-muted">{description}</p>
      </header>
      <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {solutions.map((s) => (
          <li key={s.slug}>
            <Link href={`/solutions/${s.slug}`} className="group block h-full rounded-2xl border border-line bg-surface p-6 hover:border-brand/50">
              <p className="text-sm font-bold text-brand">{s.name}</p>
              <h2 className="mt-1 text-xl font-bold tracking-tight text-balance group-hover:text-brand">{s.title}</h2>
              <p className="mt-2 leading-relaxed text-muted">{s.description}</p>
              <span className="mt-4 inline-flex items-center gap-1.5 font-bold text-brand">See how it works <ArrowRight size={16} /></span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
