import Link from "next/link";
import { Pricing } from "@/components/landing/pricing";
import { JsonLd } from "@/components/landing/json-ld";
import { brandGraph } from "@/lib/brand-schema";
import { pageMetadata, siteUrl } from "@/lib/seo";
import { liveFeatures, livePlans } from "@/server/site-content";

export const metadata = pageMetadata(
  "/pricing", "Pricing for Free, Pro and Team",
  "Compare CalBuz plans. Free has unlimited bookings and a phone app. Pro adds white label, deposits and integrations. Team adds staff and several brands.",
);

export default function PricingPage() {
  return (
    <div className="bg-canvas px-5 py-16">
      <JsonLd data={{
        "@graph": [
          ...brandGraph(),
          {
            "@type": "WebPage", "@id": siteUrl("/pricing"), url: siteUrl("/pricing"), name: "CalBuz pricing",
            isPartOf: { "@id": siteUrl("/#website") }, about: { "@id": siteUrl("/#software") },
          },
        ],
      }} />
      <div className="mx-auto max-w-6xl">
        <header className="mx-auto mb-10 max-w-2xl text-center">
          <h1 className="text-5xl font-bold tracking-tight">CalBuz pricing</h1>
          <p className="mt-5 text-lg text-muted">Start with a free booking page for one person. Every new account gets Pro free for one month. No card or automatic charge. Prices in US dollars.</p>
        </header>
        <Pricing plans={livePlans()} />
        <section className="mx-auto mt-16 max-w-3xl" data-testid="new-features-by-plan">
          <h2 className="text-2xl font-bold text-ink">Features and the plans that include them</h2>
          <div className="mt-5 overflow-x-auto rounded-2xl border border-line bg-white">
            <table className="w-full text-left text-[15px]">
              <thead className="border-b border-line text-sm text-muted">
                <tr>
                  <th className="p-4 font-semibold">Feature</th>
                  <th className="p-4 text-center font-semibold">Free</th>
                  <th className="p-4 text-center font-semibold">Pro</th>
                  <th className="p-4 text-center font-semibold">Team</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {liveFeatures().map((f) => {
                  const has = (plan: "Free" | "Pro" | "Team") =>
                    f.plan === "Free" || (f.plan === "Pro" && plan !== "Free") || (f.plan === "Team" && plan === "Team");
                  return (
                    <tr key={f.slug}>
                      <td className="p-4">
                        <Link href={`/features/${f.slug}`} className="font-bold text-ink hover:text-brand">{f.name}</Link>
                        {f.planNote ? <span className="block text-sm text-muted">{f.planNote}</span> : null}
                      </td>
                      {(["Free", "Pro", "Team"] as const).map((plan) => (
                        <td key={plan} className="p-4 text-center" aria-label={`${plan}: ${has(plan) ? "included" : "not included"}`}>
                          {has(plan) ? <span className="font-bold text-success">✓</span> : <span className="text-muted">—</span>}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                <tr>
                  <td className="p-4 font-bold text-ink">Bookings filtered by event type</td>
                  {(["Free", "Pro", "Team"] as const).map((plan) => (
                    <td key={plan} className="p-4 text-center" aria-label={`${plan}: included`}><span className="font-bold text-success">✓</span></td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm text-muted"><Link className="font-bold text-brand" href="/features">See all features →</Link></p>
        </section>
        <section className="mx-auto mt-16 max-w-2xl space-y-4 leading-relaxed text-muted [&_a]:font-bold [&_a]:text-brand">
          <h2 className="text-2xl font-bold text-ink">Which plan fits my schedule?</h2>
          <p>Working alone? Use Free to offer a short consultation and a full session on the same page. You can <Link href="/help/how-calbuz-works">test the booking process</Link> before sharing it.</p>
          <p>Free includes <Link href="/help/calendar-sync">one calendar connection</Link>. Choose Pro to sync additional calendars, collect deposits or <Link href="/integrations/zoom">create Zoom meetings</Link> for appointments.</p>
          <p>Choose Team if clients need to pick a staff member or book with whoever is free. See a <Link href="/help/salon-booking-system">sample salon schedule</Link> for a shared workplace.</p>
        </section>
      </div>
    </div>
  );
}
