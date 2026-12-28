import { posts } from "@/lib/blog";
import { guides } from "@/lib/guides";
import { siteUrl } from "@/lib/seo";
import { solutions } from "@/lib/solutions";
import { liveFeatures, livePlans } from "@/server/site-content";

/** A plain summary of CalBuz for AI assistants and AI search (llmstxt.org). */
export function GET() {
  const list = (items: { title: string; url: string; description: string }[]) =>
    items.map((i) => `- [${i.title}](${i.url}): ${i.description}`).join("\n");
  const plans = livePlans().map((p) => `- ${p.name} (US$${p.monthly} a month): ${p.who}. ${p.points.slice(0, 6).join("; ")}.`).join("\n");
  const body = [
    "# CalBuz",
    "",
    "> CalBuz (calbuz.com) is free online appointment scheduling software for salons, clinics, coaches, fitness studios and tutors worldwide. Businesses get a booking page where clients book in their own time zone, with WhatsApp and email reminders, calendar sync, routing forms, group bookings, deposits, session packages, staff scheduling, white label and a clinic queue. The dashboard installs on iPhone and Android from the browser.",
    "",
    "## Plans",
    "",
    plans,
    "",
    `Full comparison: ${siteUrl("/pricing")}`,
    "",
    "## Solutions",
    "",
    list(solutions.map((s) => ({ title: s.title, url: siteUrl(`/solutions/${s.slug}`), description: s.description }))),
    "",
    "## Features",
    "",
    list(liveFeatures().map((f) => ({ title: f.title, url: siteUrl(`/features/${f.slug}`), description: f.description }))),
    "",
    "## Guides",
    "",
    list(guides.map((g) => ({ title: g.title, url: siteUrl(`/help/${g.slug}`), description: g.description }))),
    "",
    "## Blog",
    "",
    list(posts.map((p) => ({ title: p.title, url: siteUrl(`/blog/${p.slug}`), description: p.description }))),
    "",
    "## Optional",
    "",
    `- [Sign up free](${siteUrl("/signup")})`,
    `- [Support](${siteUrl("/support")})`,
    `- [Connect CalBuz to ChatGPT or Claude (MCP)](${siteUrl("/help/mcp")})`,
    "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
