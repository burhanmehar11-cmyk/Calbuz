import { AiBooking } from "@/components/landing/ai-booking";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/landing/json-ld";
import { categories, collections, posts, postsFor, readMinutes, topics, type Post } from "@/lib/blog";
import { pageMetadata, siteUrl } from "@/lib/seo";
import { Archive, Cards, Cover, published } from "../stories";

export function generateStaticParams() {
  return [...Object.keys(collections), ...posts.map((p) => p.slug)].map((slug) => ({ slug }));
}

function getCollection(slug: string) {
  return Object.hasOwn(collections, slug) ? collections[slug as keyof typeof collections] : undefined;
}

function getPost(slug: string) {
  return posts.find((p) => p.slug === slug) ?? notFound();
}

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">) {
  const { slug } = await params;
  const collection = getCollection(slug);
  if (collection) {
    const title = slug === "compare-calbuz" ? "Scheduling software comparisons" : collection[0] + " articles";
    return pageMetadata(`/blog/${slug}`, title, collection[1]);
  }
  const post = getPost(slug);
  const base = pageMetadata(`/blog/${slug}`, post.seoTitle ?? post.title, post.description, true);
  const images = [siteUrl(`/blog/${slug}.png`)];
  return {
    ...base,
    openGraph: { ...base.openGraph, images, type: "article", publishedTime: post.date },
    twitter: { ...base.twitter, images },
  };
}

function StructuredData({ post }: { post: Post }) {
  const url = siteUrl(`/blog/${post.slug}`);
  const category = categories[post.category][0];
  const publisher = { "@type": "Organization", name: "CalBuz", url: siteUrl("/") };
  return <JsonLd data={{
    "@graph": [
      {
        "@type": "BlogPosting", headline: post.title, description: post.description,
        mainEntityOfPage: url, articleSection: category, datePublished: post.date,
        image: siteUrl(`/blog/${post.slug}.png`), author: publisher, publisher,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "CalBuz Blog", item: siteUrl("/blog") },
          { "@type": "ListItem", position: 2, name: category, item: siteUrl(`/blog/${post.category}`) },
          { "@type": "ListItem", position: 3, name: post.title, item: url },
        ],
      },
    ],
  }} />;
}

export default async function BlogPage({ params }: PageProps<"/blog/[slug]">) {
  const { slug } = await params;
  const collection = getCollection(slug);
  if (collection) {
    const list = postsFor(slug);
    return (
      <>
        <JsonLd data={{
          "@type": "CollectionPage", name: collection[0], description: collection[1], url: siteUrl(`/blog/${slug}`),
          isPartOf: { "@id": siteUrl("/#website") },
          mainEntity: {
            "@type": "ItemList",
            itemListElement: list.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: siteUrl(`/blog/${p.slug}`), name: p.title })),
          },
        }} />
        <Archive title={collection[0]} description={collection[1]} posts={list} />
      </>
    );
  }

  const post = getPost(slug);
  const score = (p: Post) => (p.category === post.category ? 3 : 0) + p.topics.filter((tag) => post.topics.includes(tag)).length;
  const related = posts.filter((p) => p !== post).sort((a, b) => score(b) - score(a)).slice(0, 3);
  return (
    <div className="mx-auto max-w-6xl px-5 pb-16">
      <StructuredData post={post} />
      <article>
        <header className="mx-auto max-w-5xl py-12 text-center">
          <nav aria-label="Article topics" className="flex flex-wrap justify-center gap-4 text-sm font-bold text-brand">
            <Link href={`/blog/${post.category}`}>{categories[post.category][0]}</Link>
            {post.topics.map((tag) => <Link key={tag} href={`/blog/${tag}`}>{topics[tag][0]}</Link>)}
          </nav>
          <h1 className="mt-5 text-4xl leading-[1.08] font-bold tracking-tight text-balance sm:text-5xl lg:text-6xl">{post.title}</h1>
          <p className="mx-auto mt-5 max-w-3xl text-xl text-balance text-muted">{post.description}</p>
          <p className="mt-6 text-sm text-muted"><strong>CalBuz</strong> · {published(post)} · {readMinutes(post)} min read</p>
        </header>
        <div className="mx-auto grid max-w-5xl items-start gap-8 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-14">
          <aside className="rounded-2xl bg-white p-5 lg:sticky lg:top-36">
            <nav aria-label="Table of contents">
              <h2 className="font-bold">Table of contents</h2>
              {post.sections.map(({ heading }, i) => (
                <a key={heading} href={`#part-${i + 1}`} className="mt-3 block text-sm leading-relaxed text-muted hover:text-brand">{heading}</a>
              ))}
            </nav>
            <Link href="/signup" className="btn-primary mt-6 hidden w-full lg:inline-flex">Start free →</Link>
          </aside>
          <div className="min-w-0 space-y-10 text-lg leading-relaxed">
            <Cover post={post} preload />
            <p>{post.lead}</p>
            {post.slug === "appointment-scheduling-chatgpt-claude" && <AiBooking />}
            {post.sections.map(({ heading, paragraphs, table, sample }, i) => (
              <section key={heading} id={`part-${i + 1}`} className="scroll-mt-40 space-y-5">
                <h2 className="text-3xl font-bold tracking-tight">{heading}</h2>
                {paragraphs.map((p) => <p key={p}>{p}</p>)}
                {table && <div className="overflow-x-auto rounded-2xl border border-line" tabIndex={0}>
                  <table className="w-full bg-white text-left text-sm leading-relaxed">
                    <thead className="bg-tint"><tr>{table.columns.map((col) => <th scope="col" className="p-3" key={col}>{col}</th>)}</tr></thead>
                    <tbody>{table.rows.map(([first, ...cells]) => (
                      <tr key={first} className="border-t border-line align-top">
                        <th scope="row" className="p-3">{first}</th>
                        {cells.map((cell, index) => <td key={index} className="p-3">{cell}</td>)}
                      </tr>
                    ))}</tbody>
                  </table>
                </div>}
                {sample && <blockquote className="whitespace-pre-line rounded-r-2xl border-l-4 border-brand bg-tint p-6">{sample}</blockquote>}
              </section>
            ))}
            <section className="border-t border-line pt-6 text-base">
              <h2 className="font-bold">Sources and further reading</h2>
              {post.category === "compare-calbuz" && <p className="mt-2 text-muted">CalBuz publishes this comparison. We checked public US dollar prices on {published(post)}. Plans, promotions and fees can change.</p>}
              <ul className="mt-3 space-y-2 text-brand underline underline-offset-4">
                {post.links.map(([label, href]) => <li key={href}><Link href={href}>{label}</Link></li>)}
              </ul>
            </section>
            <Link className="btn-primary" href="/signup">Create a free booking page →</Link>
          </div>
        </div>
      </article>
      <section className="mt-16 border-t border-line pt-12">
        <h2 className="text-3xl font-bold tracking-tight">Related articles</h2>
        <Cards posts={related} />
      </section>
    </div>
  );
}
