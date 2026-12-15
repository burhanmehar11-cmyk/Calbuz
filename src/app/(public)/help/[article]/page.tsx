import { McpAddress } from "@/components/mcp-address";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { JsonLd } from "@/components/landing/json-ld";
import { guides } from "@/lib/guides";
import { pageMetadata, siteUrl } from "@/lib/seo";

export function generateStaticParams() {
  return guides.map(({ slug }) => ({ article: slug }));
}

async function getGuide(params: PageProps<"/help/[article]">["params"]) {
  const { article } = await params;
  return guides.find(({ slug }) => slug === article) ?? notFound();
}

export async function generateMetadata({ params }: PageProps<"/help/[article]">) {
  const guide = await getGuide(params);
  return pageMetadata(`/help/${guide.slug}`, guide.title, guide.description, true);
}

export default async function ArticlePage({ params }: PageProps<"/help/[article]">) {
  const guide = await getGuide(params);
  const { slug, title, description, example, source } = guide;
  const url = siteUrl(`/help/${slug}`);
  return (
    <div className="mx-auto max-w-5xl px-5 pt-10 pb-16">
      <JsonLd data={{
        "@graph": [
          {
            "@type": "Article", headline: title, description, mainEntityOfPage: url,
            author: { "@type": "Organization", name: "CalBuz", url: siteUrl("/") },
          },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "CalBuz", item: siteUrl("/") },
              { "@type": "ListItem", position: 2, name: "Scheduling guides", item: siteUrl("/help") },
              { "@type": "ListItem", position: 3, name: title, item: url },
            ],
          },
        ],
      }} />
      <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm font-semibold text-muted">
        <Link href="/">CalBuz</Link> / <Link href="/help">Scheduling guides</Link> / <span className="text-brand">{guide.category}</span>
      </nav>
      <article>
        <header className="my-10 max-w-3xl">
          <h1 className="text-4xl leading-tight font-bold tracking-tight sm:text-5xl">{title}</h1>
          <p className="mt-5 text-xl leading-relaxed text-muted">{guide.intro}</p>
          <p className="mt-4 text-sm font-semibold">By CalBuz</p>
        </header>
        <div className="grid items-start gap-12 lg:grid-cols-[1fr_17rem]">
          <div className="space-y-10 text-[17px] leading-relaxed">
            {guide.sections.map(([heading, ...paragraphs], i) => (
              <section key={heading} id={`step-${i + 1}`} className="scroll-mt-24">
                <h2 className="text-2xl font-bold tracking-tight">{heading}</h2>
                {slug === "mcp" && i === 0 && <div className="mt-4"><McpAddress /></div>}
                {paragraphs.map((p) => <p key={p} className="mt-4">{p}</p>)}
                {i === 0 && (
                  <aside className="mt-7 rounded-2xl bg-tint p-6">
                    <h3 className="font-bold text-brand">{example.title}</h3>
                    <dl className="mt-3 divide-y divide-brand/15 text-base">
                      {example.rows.map(([label, value]) => (
                        <div key={label} className="grid gap-1 py-3 sm:grid-cols-[1fr_2fr] sm:gap-4">
                          <dt className="font-semibold">{label}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </aside>
                )}
              </section>
            ))}
            {source && (
              <p className="text-sm text-muted">
                Plan details reviewed 11 December 2026. Check <a className="text-brand underline" href={source.url}>{source.name}</a> and <Link className="text-brand underline" href="/pricing">CalBuz pricing</Link> for current terms.
              </p>
            )}
          </div>
          <aside className="rounded-2xl bg-canvas p-6 lg:sticky lg:top-24">
            <nav aria-label="Related guides" className="grid gap-4">
              <h2 className="font-bold">Related guides</h2>
              {guides.filter((other) => guide.related.includes(other.slug)).map((other) => (
                <Link key={other.slug} href={`/help/${other.slug}`} className="text-sm font-semibold text-brand hover:underline">
                  {other.title}
                </Link>
              ))}
            </nav>
            <Link className="btn-primary mt-6 w-full" href="/signup">Start free <ArrowRight size={16} /></Link>
            <Link className="mt-3 block text-center text-sm font-semibold" href="/pricing">Compare plans</Link>
          </aside>
        </div>
      </article>
    </div>
  );
}
