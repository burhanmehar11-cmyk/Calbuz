import { JsonLd } from "@/components/landing/json-ld";
import { posts } from "@/lib/blog";
import { pageMetadata, siteUrl } from "@/lib/seo";
import { Archive } from "./stories";

const description = "Compare scheduling apps, plan your workday and find better ways to invite clients, confirm appointments and follow up.";
export const metadata = pageMetadata("/blog", "Blog | Scheduling tips and software comparisons", description);

export default function Blog() {
  return (
    <>
      <JsonLd data={{
        "@type": "Blog", name: "CalBuz Blog", url: siteUrl("/blog"), description,
        blogPost: posts.map((post) => ({
          "@type": "BlogPosting", headline: post.title, url: siteUrl(`/blog/${post.slug}`),
          datePublished: post.date, author: { "@type": "Organization", name: "CalBuz" },
          image: siteUrl(`/blog/${post.slug}.png`),
        })),
      }} />
      <Archive title="CalBuz Blog" description={description} posts={posts} />
    </>
  );
}
