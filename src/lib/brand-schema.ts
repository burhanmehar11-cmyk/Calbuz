import { PLANS } from "./plans";
import { siteUrl } from "./seo";
import { PROFILES } from "./brand-profiles";

/**
 * Who CalBuz is, for search engines (schema.org). This is what lets Google show
 * "CalBuz" as the site name and connect the brand to its logo and profiles.
 * BRAND_SAME_AS: comma-separated links to CalBuz's official profiles
 * (LinkedIn, X, Facebook, Instagram, YouTube, Product Hunt…).
 */
export function brandGraph() {
  const extra = (process.env.BRAND_SAME_AS ?? "").split(",").map((s) => s.trim()).filter((s) => /^https:\/\//.test(s));
  const sameAs = [...new Set([PROFILES.trustpilot, PROFILES.productHunt, ...extra])];
  const org = siteUrl("/#organization");
  return [
    {
      "@type": "Organization",
      "@id": org,
      name: "CalBuz",
      alternateName: ["Calbuz", "Cal Buz"],
      url: siteUrl("/"),
      logo: { "@type": "ImageObject", url: siteUrl("/brand/app-icon-512.png"), width: 512, height: 512 },
      description: "CalBuz is free online appointment scheduling software for salons, clinics, coaches, fitness studios and tutors worldwide.",
      ...(sameAs.length ? { sameAs } : {}),
    },
    {
      "@type": "WebSite",
      "@id": siteUrl("/#website"),
      name: "CalBuz",
      alternateName: ["Calbuz", "CalBuz booking"],
      url: siteUrl("/"),
      inLanguage: "en",
      publisher: { "@id": org },
    },
    {
      "@type": "SoftwareApplication",
      "@id": siteUrl("/#software"),
      name: "CalBuz",
      url: siteUrl("/"),
      applicationCategory: "BusinessApplication",
      applicationSubCategory: "Appointment scheduling software",
      operatingSystem: "Web",
      description: "Online booking pages with WhatsApp and email reminders, calendar sync, routing forms, deposits, packages, staff scheduling and a clinic queue.",
      publisher: { "@id": org },
      offers: PLANS.map((p) => ({
        "@type": "Offer",
        name: `CalBuz ${p.name}`,
        price: String(p.monthly),
        priceCurrency: "USD",
        url: siteUrl("/pricing"),
        ...(p.monthly ? { priceSpecification: { "@type": "UnitPriceSpecification", price: String(p.monthly), priceCurrency: "USD", unitCode: "MON" } } : {}),
      })),
      featureList: [
        "Unlimited bookings on the free plan",
        "Installs on iPhone and Android, with booking notifications",
        "WhatsApp and email appointment reminders",
        "Google Calendar and Outlook sync",
        "Google Meet, Microsoft Teams and Zoom links",
        "Routing forms",
        "Custom questions on the booking form",
        "Group bookings with a set number of seats",
        "Booking page templates",
        "White label booking pages and emails",
        "Deposits and session packages",
        "Staff scheduling and round robin",
        "Clinic queue with WhatsApp turn alerts",
      ],
    },
  ];
}
