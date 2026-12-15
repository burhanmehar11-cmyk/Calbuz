import Link from "next/link";
import { Pricing } from "@/components/landing/pricing";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(
  "/pricing", "Pricing for Free, Pro and Team",
  "Compare CalBuz plans for online booking. Start free with unlimited bookings, connect one calendar for free or manage up to five staff on Team.",
);

export default function PricingPage() {
  return (
    <div className="bg-canvas px-5 py-16">
      <div className="mx-auto max-w-6xl">
        <header className="mx-auto mb-10 max-w-2xl text-center">
          <h1 className="text-5xl font-bold tracking-tight">CalBuz pricing</h1>
          <p className="mt-5 text-lg text-muted">Start with a free booking page for one person. Try Pro for 14 days from Plan & billing. No card or automatic charge. Prices in US dollars.</p>
        </header>
        <Pricing />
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
