import Image from "next/image";
import { BrandTile } from "@/components/brand-logo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Check } from "lucide-react";
import { JsonLd } from "@/components/landing/json-ld";
import { posts } from "@/lib/blog";
import { InstallSteps } from "@/components/phone/install";
import { pageMetadata, siteUrl } from "@/lib/seo";
import { liveFeatures } from "@/server/site-content";

export function generateStaticParams() {
  return liveFeatures().map(({ slug }) => ({ slug }));
}

async function getFeature(params: PageProps<"/features/[slug]">["params"]) {
  const { slug } = await params;
  return liveFeatures().find((f) => f.slug === slug) ?? notFound();
}

export async function generateMetadata({ params }: PageProps<"/features/[slug]">) {
  const f = await getFeature(params);
  const base = pageMetadata(`/features/${f.slug}`, f.seoTitle ?? f.title, f.description);
  const images = [siteUrl(f.image)];
  return { ...base, openGraph: { ...base.openGraph, images }, twitter: { ...base.twitter, images } };
}

export default async function FeaturePage({ params }: PageProps<"/features/[slug]">) {
  const f = await getFeature(params);
  const url = siteUrl(`/features/${f.slug}`);
  const post = posts.find((p) => p.slug === f.post);
  const others = liveFeatures().filter((o) => o.slug !== f.slug).slice(0, 3);
  return (
    <div className="mx-auto max-w-5xl px-5 pt-10 pb-16">
      <JsonLd data={{
        "@graph": [
          {
            "@type": "WebPage", name: f.title, description: f.description, url,
            about: { "@type": "SoftwareApplication", name: "CalBuz", applicationCategory: "BusinessApplication", operatingSystem: "Web" },
          },
          {
            "@type": "FAQPage",
            mainEntity: f.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
          },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "CalBuz", item: siteUrl("/") },
              { "@type": "ListItem", position: 2, name: "Features", item: siteUrl("/features") },
              { "@type": "ListItem", position: 3, name: f.name, item: url },
            ],
          },
        ],
      }} />
      <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm font-semibold text-muted">
        <Link href="/">CalBuz</Link> / <Link href="/features">Features</Link> / <span className="text-brand">{f.name}</span>
      </nav>
      <header className="my-10 grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
        <div>
          {f.brands ? <div className="mb-4"><BrandTile brands={f.brands} size={56} /></div> : null}
          <p className="badge bg-tint text-brand" data-testid="feature-plan">{f.plan === "Free" ? "Free on every plan" : `Included in ${f.plan}${f.plan === "Pro" ? " and Team" : ""}`}</p>
          <h1 className="mt-4 text-4xl leading-tight font-bold tracking-tight text-balance sm:text-5xl">{f.title}</h1>
          <p className="mt-5 text-xl leading-relaxed text-muted">{f.intro}</p>
          {f.planNote ? <p className="mt-3 text-sm font-semibold text-muted">{f.planNote}</p> : null}
          <div className="mt-7 flex flex-wrap gap-3">
            <Link className="btn-primary" href="/signup">Start free</Link>
            <Link className="btn-secondary" href="/pricing">Compare plans</Link>
          </div>
        </div>
        <Image src={f.image} width={1280} height={696} alt="" preload className="w-full rounded-2xl" sizes="(max-width: 1024px) 95vw, 480px" />
      </header>

      {f.install ? (
        <section id="install" className="mb-10 scroll-mt-24 rounded-3xl bg-tint p-6 sm:p-8">
          <h2 className="text-2xl font-bold tracking-tight">Put CalBuz on your phone</h2>
          <p className="mt-2 mb-6 max-w-2xl leading-relaxed text-muted">It installs from this page, so there&rsquo;s nothing to look for in an app store. New here? Install it first, then sign up in the app.</p>
          <InstallSteps />
        </section>
      ) : null}

      <section className="grid gap-5 sm:grid-cols-2">
        {f.benefits.map(([title, text]) => (
          <div key={title} className="rounded-2xl border border-line p-6">
            <h2 className="flex items-start gap-2 text-lg font-bold"><Check size={20} className="mt-0.5 shrink-0 text-brand" /> {title}</h2>
            <p className="mt-2 leading-relaxed text-muted">{text}</p>
          </div>
        ))}
      </section>

      <section className="mt-14">
        <h2 className="text-2xl font-bold tracking-tight">How to set it up</h2>
        <ol className="mt-5 space-y-3 text-[17px] leading-relaxed">
          {f.steps.map((s, i) => (
            <li key={s} className="flex gap-4">
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-brand font-bold text-on-brand">{i + 1}</span>
              <span className="pt-0.5">{s}</span>
            </li>
          ))}
        </ol>
        {post ? (
          <Link href={`/blog/${post.slug}`} className="mt-6 inline-flex items-center gap-1.5 font-bold text-brand hover:underline">
            Read the full guide: {post.title} <ArrowRight size={16} />
          </Link>
        ) : null}
      </section>

      <section className="mt-14">
        <h2 className="text-2xl font-bold tracking-tight">Frequently asked questions</h2>
        <div className="mt-5 divide-y divide-line rounded-2xl border border-line">
          {f.faq.map(([q, a]) => (
            <details key={q} className="group p-5">
              <summary className="cursor-pointer list-none font-bold">{q}</summary>
              <p className="mt-2 leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <nav aria-label="More features" className="mt-14">
        <h2 className="text-2xl font-bold tracking-tight">More features</h2>
        <ul className="mt-5 grid gap-4 sm:grid-cols-3">
          {others.map((o) => (
            <li key={o.slug}>
              <Link href={`/features/${o.slug}`} className="block rounded-2xl bg-canvas p-5 font-bold hover:text-brand">
                {o.name}
                <span className="mt-1 block text-sm font-semibold text-muted">{o.plan === "Free" ? "Free on every plan" : `${o.plan} plan`}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
