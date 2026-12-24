import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Check } from "lucide-react";
import { JsonLd } from "@/components/landing/json-ld";
import { pageMetadata, siteUrl } from "@/lib/seo";
import { solutionBySlug, solutions } from "@/lib/solutions";

export function generateStaticParams() {
  return solutions.map(({ slug }) => ({ slug }));
}

async function getSolution(params: PageProps<"/solutions/[slug]">["params"]) {
  const { slug } = await params;
  return solutionBySlug(slug) ?? notFound();
}

export async function generateMetadata({ params }: PageProps<"/solutions/[slug]">) {
  const s = await getSolution(params);
  return pageMetadata(`/solutions/${s.slug}`, s.seoTitle ?? s.title, s.description);
}

const planLabel = (p: string) => (p === "Free" ? "Free" : p === "Pro" ? "Pro" : "Team");

export default async function SolutionPage({ params }: PageProps<"/solutions/[slug]">) {
  const s = await getSolution(params);
  const url = siteUrl(`/solutions/${s.slug}`);
  const others = solutions.filter((o) => o.slug !== s.slug);
  return (
    <div className="mx-auto max-w-5xl px-5 pt-10 pb-16">
      <JsonLd data={{
        "@graph": [
          {
            "@type": "WebPage", name: s.title, description: s.description, url,
            about: { "@id": siteUrl("/#software") },
          },
          {
            "@type": "FAQPage",
            mainEntity: s.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
          },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "CalBuz", item: siteUrl("/") },
              { "@type": "ListItem", position: 2, name: "Solutions", item: siteUrl("/solutions") },
              { "@type": "ListItem", position: 3, name: s.name, item: url },
            ],
          },
        ],
      }} />
      <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm font-semibold text-muted">
        <Link href="/">CalBuz</Link> / <Link href="/solutions">Solutions</Link> / <span className="text-brand">{s.name}</span>
      </nav>
      <header className="my-10 max-w-3xl">
        <p className="eyebrow text-brand">CalBuz for {s.name.toLowerCase()}</p>
        <h1 className="mt-3 text-4xl leading-tight font-bold tracking-tight text-balance sm:text-5xl">{s.title}</h1>
        <p className="mt-5 text-xl leading-relaxed text-muted">{s.intro}</p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link className="btn-primary" href="/signup">Create your free booking page</Link>
          <Link className="btn-secondary" href="/pricing">Compare plans</Link>
        </div>
      </header>

      <section aria-labelledby="what">
        <h2 id="what" className="sr-only">What CalBuz does for {s.name.toLowerCase()}</h2>
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {s.points.map(([title, text, plan]) => (
            <li key={title} className="rounded-2xl border border-line p-6">
              <div className="flex items-start justify-between gap-3">
                <h3 className="flex items-start gap-2 text-lg font-bold"><Check size={20} className="mt-0.5 shrink-0 text-brand" /> {title}</h3>
                <span className={`badge shrink-0 ${plan === "Team" ? "bg-ink text-white" : "bg-tint text-brand"}`}>{planLabel(plan)}</span>
              </div>
              <p className="mt-2 leading-relaxed text-muted">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-14">
        <h2 className="text-2xl font-bold tracking-tight">{s.example.title}</h2>
        <table className="mt-5 w-full overflow-hidden rounded-2xl border border-line text-left">
          <tbody className="divide-y divide-line">
            {s.example.rows.map(([a, b]) => (
              <tr key={a + b}>
                <th scope="row" className="w-40 bg-canvas p-4 font-mono text-sm font-medium">{a}</th>
                <td className="p-4">{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mt-14">
        <h2 className="text-2xl font-bold tracking-tight">Frequently asked questions</h2>
        <div className="mt-5 divide-y divide-line rounded-2xl border border-line">
          {s.faq.map(([q, a]) => (
            <details key={q} className="group p-5" open>
              <summary className="cursor-pointer list-none font-bold">{q}</summary>
              <p className="mt-2 leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mt-14">
        <h2 className="text-2xl font-bold tracking-tight">Guides and features</h2>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {s.links.map(([label, href]) => (
            <li key={href}>
              <Link href={href} className="flex items-center justify-between rounded-2xl bg-canvas p-5 font-bold hover:text-brand">
                {label} <ArrowRight size={16} />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <nav aria-label="Other solutions" className="mt-14">
        <h2 className="text-2xl font-bold tracking-tight">CalBuz for other businesses</h2>
        <ul className="mt-5 flex flex-wrap gap-3">
          {others.map((o) => (
            <li key={o.slug}>
              <Link href={`/solutions/${o.slug}`} className="inline-block rounded-full border border-line px-4 py-2 font-bold hover:border-brand hover:text-brand">{o.name}</Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
