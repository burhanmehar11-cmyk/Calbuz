import Image from "next/image";
import Link from "next/link";
import { categories, readMinutes, topics, type Post } from "@/lib/blog";

export function published(post: Post) {
  return <time dateTime={post.date}>{new Date(post.date).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" })}</time>;
}

export function Cover({ post, preload = false }: { post: Post; preload?: boolean }) {
  return (
    <Image src={`/blog/${post.slug}.png`} width={1280} height={696} alt="" preload={preload}
      sizes="(max-width: 760px) 95vw, (max-width: 1024px) 50vw, 740px"
      className="w-full rounded-2xl" />
  );
}

function Card({ post, featured = false }: { post: Post; featured?: boolean }) {
  return (
    <article className={featured ? "grid items-center gap-7 border-b border-line pb-10 lg:grid-cols-[1.4fr_1fr] lg:gap-12" : "grid content-start gap-5"}>
      <Link href={`/blog/${post.slug}`} tabIndex={-1} aria-hidden="true"><Cover post={post} preload={featured} /></Link>
      <div>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted sm:text-sm">
          <Link className="font-bold text-brand" href={`/blog/${post.category}`}>{categories[post.category][0]}</Link>
          <span>{published(post)} · {readMinutes(post)} min read</span>
        </p>
        <h2 className={`mt-3 font-bold tracking-tight text-balance hover:text-brand ${featured ? "text-3xl lg:text-4xl" : "text-2xl"}`}>
          <Link href={`/blog/${post.slug}`}>{post.title}</Link>
        </h2>
        <p className="mt-3 leading-relaxed text-muted">{post.description}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          {post.topics.map((tag) => <Link key={tag} href={`/blog/${tag}`} className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-bold hover:bg-tint">{topics[tag][0]}</Link>)}
        </div>
      </div>
    </article>
  );
}

export function Cards({ posts }: { posts: Post[] }) {
  return <div className="mt-10 grid gap-x-7 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
    {posts.map((post) => <Card key={post.slug} post={post} />)}
  </div>;
}

export function Archive({ title, description, posts }: { title: string; description: string; posts: Post[] }) {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-16">
      <header className="mx-auto max-w-3xl py-12 text-center lg:py-16">
        <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">{title}</h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-balance text-muted">{description}</p>
      </header>
      <Card post={posts[0]} featured />
      <Cards posts={posts.slice(1)} />
      <aside className="mt-16 flex flex-wrap items-center justify-between gap-5 rounded-3xl bg-tint p-8">
        <h2 className="text-2xl font-bold tracking-tight">Ready to set up your booking page?</h2>
        <Link className="btn-primary" href="/help/how-calbuz-works">Read the setup guide →</Link>
      </aside>
    </div>
  );
}
