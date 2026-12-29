import { requestTrial } from "@/app/(auth)/actions";
import { BrandLogo, BrandTile, type Brand } from "@/components/brand-logo";
import { PROVIDERS, missingSetup } from "@/server/integrations/providers";
import type { CSSProperties } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BellRing,
  Briefcase,
  CalendarDays,
  Check,
  CircleCheck,
  Code2,
  Dumbbell,
  Globe,
  GraduationCap,
  HeartPulse,
  Languages,
  Link2,
  ListChecks,
  MessageCircle,
  Music,
  Palette,
  PawPrint,
  Scissors,
  Sparkles,
  Stethoscope,
  Store,
  UserCheck,
  Wallet,
} from "lucide-react";
import { CalbuzExtras } from "@/components/calbuz-extras";
import { Logo } from "@/components/logo";
import { Avatar, AvatarStack, type FaceName } from "@/components/landing/avatar";
import { AiBooking } from "@/components/landing/ai-booking";
import { HeroDemo } from "@/components/landing/hero-demo";
import { Lifecycle } from "@/components/landing/lifecycle";
import { Pricing } from "@/components/landing/pricing";
import { RevealOnScroll } from "@/components/landing/reveal";
import { RotatingWords } from "@/components/landing/rotating-words";
import { SiteNav } from "@/components/landing/site-nav";
import { TimezoneDemo } from "@/components/landing/timezone-demo";
import { JsonLd } from "@/components/landing/json-ld";
import { ReviewBadges, ReviewCallout } from "@/components/landing/review-badges";
import { PROFILES } from "@/lib/brand-profiles";
import { brandGraph } from "@/lib/brand-schema";
import { pageMetadata } from "@/lib/seo";
import { liveFeatures, livePlans } from "@/server/site-content";
import { AtSign, BadgeCheck, CirclePlus, DoorOpen, EyeOff, FileText, Gift, Hourglass, Layers, LayoutDashboard, LayoutTemplate, MailPlus, MessageSquareText, Percent, Route, Smartphone, Star, Users } from "lucide-react";

/** For the features that have no brand's logo to show. */
const FEATURE_ICONS: Record<string, typeof Globe> = {
  "white-label-dashboard": LayoutDashboard,
  "waiting-list": Hourglass,
  "gift-cards": Gift,
  reviews: Star,
  "booking-page-languages": Languages,
  "service-extras": CirclePlus,
  "invoices-and-tax": FileText,
  "rooms-and-equipment": DoorOpen,
  "staff-commission": Percent,
  "booking-email-copies": MailPlus,
  "phone-app": Smartphone,
  "white-label": EyeOff,
  "ai-assistant": MessageSquareText,
  "booking-form-questions": ListChecks,
  "multiple-brands": Layers,
  "send-from-your-own-email": AtSign,
  "membership-booking": BadgeCheck,
  "routing-forms": Route,
  "booking-page-templates": LayoutTemplate,
  "group-bookings": Users,
};

export const metadata = pageMetadata(
  "/",
  "CalBuz | Free Appointment Booking & Scheduling Software",
  "CalBuz is free appointment booking software for salons, clinics, coaches and tutors. Get a booking page, WhatsApp and email reminders, calendar sync and deposits.",
);

const delay = (ms: number) => ({ "--reveal-delay": `${ms}ms` }) as CSSProperties;

const TRADES = [
  { icon: Scissors, label: "Hair salons" },
  { icon: Sparkles, label: "Beauty and spa" },
  { icon: Stethoscope, label: "Clinics" },
  { icon: HeartPulse, label: "Physiotherapy" },
  { icon: GraduationCap, label: "Tutors" },
  { icon: Briefcase, label: "Consultants" },
  { icon: Dumbbell, label: "Fitness studios" },
  { icon: Palette, label: "Photographers" },
  { icon: Music, label: "Music teachers" },
  { icon: PawPrint, label: "Pet groomers" },
  { icon: UserCheck, label: "Coaches" },
  { icon: Store, label: "Barbers" },
];

const BOOK_NOW = [
  { text: "Book now", lang: "en" },
  { text: "Reservar", lang: "es" },
  { text: "Réserver", lang: "fr" },
  { text: "احجز الآن", lang: "ar", dir: "rtl" },
  { text: "ابھی بک کریں", lang: "ur", dir: "rtl" },
  { text: "Abhi book karein", lang: "ur-Latn" },
] as const;

const PERSONAS: {
  face: FaceName;
  role: string;
  place: string;
  service: string;
  price: string;
  quote: string;
  icon: typeof Scissors;
}[] = [
  {
    face: "aisha",
    role: "Salon owner",
    place: "4 staff · Lahore",
    service: "Bridal makeup",
    price: "Rs 25,000 · Rs 5,000 deposit",
    quote: "Deposits on big bookings, WhatsApp reminders for everyone and walk-ins at the front desk.",
    icon: Scissors,
  },
  {
    face: "claire",
    role: "Physiotherapist",
    place: "Solo · Manchester",
    service: "Initial assessment",
    price: "£55 · 45 min",
    quote: "Intake questions before the first visit and email reminders with a calendar invite.",
    icon: HeartPulse,
  },
  {
    face: "nadia",
    role: "Online tutor",
    place: "Students in 9 countries",
    service: "Maths lesson",
    price: "$30 · 60 min",
    quote: "Every student sees lesson times in their own time zone, so nobody turns up an hour late.",
    icon: GraduationCap,
  },
  {
    face: "james",
    role: "Business coach",
    place: "Solo · Dubai",
    service: "Strategy call",
    price: "AED 400 · 30 min",
    quote: "A one-time link for a VIP client and a booking page embedded on the coaching website.",
    icon: Briefcase,
  },
];

const INTEGRATIONS: { name: string; live: boolean; unavailable?: string; brand?: Brand }[] = [
  { name: "WhatsApp", brand: "whatsapp", live: true },
  { name: "Email + calendar invites", live: true },
  { name: "Your website", live: true },
  { name: "Google Calendar", brand: "google-calendar", live: missingSetup(PROVIDERS.google_calendar).length === 0, unavailable: "Setup required" },
  { name: "Outlook", brand: "outlook", live: missingSetup(PROVIDERS.outlook_calendar).length === 0, unavailable: "Setup required" },
  { name: "Zoom", brand: "zoom", live: missingSetup(PROVIDERS.zoom).length === 0, unavailable: "Setup required" },
  { name: "Slack", brand: "slack", live: true },
  { name: "Microsoft Teams", brand: "microsoft-teams", live: true },
  { name: "Google Meet", brand: "google-meet", live: true },
  { name: "HubSpot", brand: "hubspot", live: true },
  { name: "Mailchimp", brand: "mailchimp", live: true },
  { name: "Zapier", brand: "zapier", live: true },
  { name: "Meta Pixel", brand: "meta", live: true },
  { name: "Google Analytics", brand: "google-analytics", live: true },
  { name: "Stripe", brand: "stripe", live: false },
  { name: "PayPal", brand: "paypal", live: false },
];

const STATS = [
  { value: "200+", label: "countries' public holidays added for you" },
  { value: "400+", label: "time zones, shown in the client's own" },
  { value: "150+", label: "currencies for prices and deposits" },
  { value: "8", label: "languages for your booking page" },
];

const FAQS = [
  {
    q: "Is it really free?",
    a: "Yes. One person can take unlimited bookings with email reminders and WhatsApp links at no cost. Connect one Google or Outlook calendar for free. Pro adds payments, packages and more calendars. Team adds staff and walk-ins.",
  },
  {
    q: "Do my clients need an account or an app?",
    a: "No. They open your link, pick a time and give their name and a phone number or email. That's all.",
  },
  {
    q: "Is there a phone app for me?",
    a: "Yes, on every plan. You add CalBuz to your home screen from Safari on an iPhone or Chrome on Android, so there's nothing to look for in an app store. It opens full screen and can send you a notification when someone books, moves or cancels.",
  },
  {
    q: "Does it work in my country?",
    a: "CalBuz works worldwide. You choose your country, time zone and currency when you sign up, and your country's public holidays are added to your calendar.",
  },
  {
    q: "How do WhatsApp reminders work?",
    a: "CalBuz prepares each message in your client's language. You send it with one tap from your own WhatsApp, so there are no message fees. Email reminders go out on their own.",
  },
  {
    q: "Can clients in other countries book me?",
    a: "Yes. Clients see your open times in their own time zone, in am/pm or 24-hour, and you always see bookings in yours.",
  },
  {
    q: "Can I move from another booking tool?",
    a: "Yes. Import your services from a CSV or JSON file, check them and share your new link. Bookings and clients stay in your old tool.",
  },
];

const FOOTER = [
  {
    h: "Product",
    l: [
      ["How CalBuz works", "/help/how-calbuz-works"],
      ["Features", "/features"],
      ["Integrations", "/integrations"],
      ["Waiting list", "/features/waiting-list"],
      ["Gift cards", "/features/gift-cards"],
      ["Client reviews", "/features/reviews"],
      ["Phone app", "/features/phone-app"],
      ["White label", "/features/white-label"],
      ["Your brand in the dashboard", "/features/white-label-dashboard"],
      ["API documentation", "/developers"],
      ["WhatsApp reminders", "/features/whatsapp-reminders"],
      ["Time zones", "#timezones"],
      ["Pricing", "/pricing"],
      ["Scheduling guides", "/help"],
      ["CalBuz Blog", "/blog"],
    ],
  },
  {
    h: "Who it's for",
    l: [
      ["Salons and spas", "/solutions/salons-and-spas"],
      ["Clinics and therapy", "/solutions/clinics"],
      ["Coaches and consultants", "/solutions/coaches-and-consultants"],
      ["Fitness studios", "/solutions/fitness-studios"],
      ["Tutors", "/solutions/tutors"],
      ["Calendly alternative", "/help/calendly-alternative"],
    ],
  },
  {
    h: "Get started",
    l: [
      ["Sign up free", "/signup"],
      ["Log in", "/login"],
      ["Connect an AI assistant", "/help/mcp"],
      ["FAQ", "#faq"],
      ["Support", "/support"],
      ["Zoom guide", "/integrations/zoom"],
    ],
  },
];

export default function Home() {
  const all = liveFeatures();
  return (
    <div className="theme-light min-h-screen overflow-x-clip bg-white">
      <CalbuzExtras />
      <JsonLd data={{
        "@graph": [
          ...brandGraph(),
          {
            "@type": "FAQPage",
            mainEntity: FAQS.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
          },
        ],
      }} />
      <RevealOnScroll />

      <form action={requestTrial} aria-label="Pro trial offer">
        <button
          type="submit"
          className="group flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 bg-ink px-3 py-2.5 text-[13px] font-semibold text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:gap-3 sm:text-sm"
        >
          <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-ink">No card needed</span>
          <span className="group-hover:underline group-hover:underline-offset-4">Try Pro free for 1 month</span>
          <ArrowRight size={15} aria-hidden className="shrink-0 transition-transform motion-safe:group-hover:translate-x-1" />
        </button>
      </form>

      <SiteNav />

      <main>
        {/* HERO */}
        <section className="relative isolate">
          <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_60%_at_85%_10%,rgb(10_100_245/0.10),transparent_70%),radial-gradient(40%_40%_at_5%_90%,rgb(255_176_32/0.10),transparent_70%)]" />
          <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-12 sm:pt-16 lg:grid-cols-[1.05fr_1fr] lg:pb-28 lg:pt-20">
            <div>
              <AiBooking />
              <h1 className="mt-6 animate-fade-up text-[44px] font-bold leading-[1.02] tracking-[-0.035em] text-ink [animation-delay:80ms] sm:text-[60px] lg:text-[68px]">
                Unlimited appointment scheduling.
                <br />
                <span className="text-brand">Free forever.</span>
              </h1>
              <p className="mt-6 max-w-xl animate-fade-up text-lg leading-relaxed text-muted [animation-delay:160ms] sm:text-xl">
                Take unlimited solo bookings, sync one calendar and follow up on WhatsApp. Built for freelancers, coaches, salons and clinics. Add deposits and session packages with Pro.
              </p>
              <div className="mt-8 flex animate-fade-up flex-col gap-3 [animation-delay:240ms] sm:flex-row">
                <Link
                  href="/signup"
                  className="btn-primary h-13 px-7 text-[17px] shadow-[0_10px_30px_rgb(10_100_245/0.35)]"
                >
                  Sign up free <ArrowRight size={18} />
                </Link>
                <form action={requestTrial}>
                  <button className="btn-secondary h-13 w-full px-6 text-[17px]">Try Pro free for 1 month</button>
                </form>
              </div>
              <p className="mt-3 text-sm text-muted">
                No card required. After the trial, you return to Free unless you subscribe.{" "}
                <Link href="#how" className="font-semibold text-brand hover:underline">See how booking works →</Link>
              </p>
              <div className="mt-8 flex animate-fade-up flex-wrap items-center gap-3 [animation-delay:320ms]">
                <AvatarStack names={["aisha", "james", "sophie", "nadia", "claire"]} size={40} />
                <p className="min-w-[10rem] flex-1 text-sm leading-snug text-muted">
                  Built for salons, clinics, tutors
                  <br className="hidden sm:block" /> and coaches, anywhere in the world
                </p>
              </div>
              <div className="mt-5 animate-fade-up [animation-delay:400ms]">
                <ReviewBadges />
              </div>
            </div>
            <HeroDemo />
          </div>
        </section>

        {/* TRADES MARQUEE */}
        <section aria-label="Who uses CalBuz" className="border-y border-line bg-canvas py-5">
          <div className="group relative flex overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_10%,black_90%,transparent)]">
            {[0, 1].map((copy) => (
              <ul
                key={copy}
                aria-hidden={copy === 1}
                className="flex shrink-0 animate-marquee items-center gap-10 pr-10 group-hover:[animation-play-state:paused]"
              >
                {TRADES.map((t) => (
                  <li
                    key={t.label}
                    className="flex items-center gap-2 whitespace-nowrap text-[15px] font-bold text-ink/70"
                  >
                    <t.icon size={18} className="text-brand" />
                    {t.label}
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section id="how" className="scroll-mt-20 bg-canvas py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-5">
            <div data-reveal className="mx-auto max-w-2xl text-center">
              <p className="eyebrow text-brand">From link to loyal client</p>
              <h2 className="section-title text-ink">Your whole booking routine, on autopilot</h2>
              <p className="mt-4 text-lg text-muted">
                CalBuz takes care of every step between &ldquo;what times do you have?&rdquo; and &ldquo;see you
                next month&rdquo;.
              </p>
            </div>
            <Lifecycle />
          </div>
        </section>

        {/* TIME ZONES */}
        <section id="timezones" className="relative scroll-mt-20 overflow-hidden bg-ink py-20 text-white sm:py-28">
          <div className="pointer-events-none absolute -right-40 -top-40 size-[520px] rounded-full bg-brand/30 blur-[120px]" />
          <div className="pointer-events-none absolute -bottom-40 -left-40 size-[420px] rounded-full bg-iris/20 blur-[120px]" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 lg:grid-cols-2">
            <div data-reveal>
              <p className="eyebrow inline-flex items-center gap-2 text-iris">
                <Globe size={16} /> Worldwide by design
              </p>
              <h2 className="section-title text-white">Clients abroad see your hours in their time</h2>
              <p className="mt-4 text-lg leading-relaxed text-white/70">
                A client in London booking a clinic in Dubai sees London times. You see Dubai times. Nobody does the
                maths, and nobody turns up an hour early. Try it.
              </p>
              <ul className="mt-6 space-y-2.5 text-[15px] text-white/85">
                {[
                  "Detects the visitor's time zone, which they can change",
                  "am/pm or 24-hour, whichever they're used to",
                  "Confirmations and reminders in their time, with yours alongside",
                ].map((x) => (
                  <li key={x} className="flex gap-2.5">
                    <CircleCheck size={18} className="mt-0.5 shrink-0 text-iris" />
                    {x}
                  </li>
                ))}
              </ul>
            </div>
            <div data-reveal style={delay(120)}>
              <TimezoneDemo />
            </div>
          </div>
        </section>

        {/* FEATURES BENTO */}
        <section id="features" className="scroll-mt-20 py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-5">
            <div data-reveal className="max-w-2xl">
              <p className="eyebrow text-brand">Features</p>
              <h2 className="section-title text-ink">Everything a booking needs. Nothing it doesn&rsquo;t.</h2>
            </div>

            <div className="mt-12 grid gap-5 md:grid-cols-6">
              {/* Questions */}
              <div data-reveal className="bento md:col-span-4">
                <div className="grid h-full gap-6 sm:grid-cols-2">
                  <div>
                    <FeatureIcon icon={ListChecks} />
                    <h3 className="bento-title">Ask what you need to know</h3>
                    <p className="bento-body">
                      Add questions to any service: text, choices, a date, a number or a box to tick. Answers arrive
                      with the booking.
                    </p>
                  </div>
                  <div className="space-y-2.5 rounded-[16px] bg-canvas p-4 text-sm">
                    <p className="font-bold text-ink">What&rsquo;s your skin type?</p>
                    <div className="grid grid-cols-2 gap-2">
                      {["Dry", "Oily", "Combination", "Not sure"].map((o, i) => (
                        <span
                          key={o}
                          className={`rounded-[10px] border px-3 py-2 font-semibold ${
                            i === 2
                              ? "border-brand bg-white text-brand ring-2 ring-brand/15"
                              : "border-line bg-white text-ink"
                          }`}
                        >
                          {o}
                        </span>
                      ))}
                    </div>
                    <p className="pt-1 font-bold text-ink">Any allergies?</p>
                    <span className="block rounded-[10px] border border-line bg-white px-3 py-2 text-muted">
                      Nuts, fragrance
                    </span>
                  </div>
                </div>
              </div>

              {/* One-time link */}
              <div data-reveal style={delay(80)} className="bento md:col-span-2">
                <FeatureIcon icon={Link2} />
                <h3 className="bento-title">One-time links</h3>
                <p className="bento-body">
                  A private link for a VIP or a hard-to-fit client that works for one booking only.
                </p>
                <div className="mt-5 flex items-center gap-2 rounded-full border border-dashed border-brand/50 bg-tint px-3 py-2 text-xs font-bold text-brand">
                  <Link2 size={14} /> calbuz.app/s/k3Xq9…
                  <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-[10px] text-ink">1 use</span>
                </div>
              </div>

              {/* Languages */}
              <div data-reveal className="bento md:col-span-2">
                <FeatureIcon icon={Languages} />
                <h3 className="bento-title">Messages in their language</h3>
                <p className="bento-body">English, Spanish, French, Arabic, Urdu and Roman Urdu, set per client.</p>
                <div className="mt-5 flex h-12 items-center justify-center overflow-hidden rounded-full bg-brand text-lg font-bold text-white">
                  <RotatingWords words={BOOK_NOW} />
                </div>
              </div>

              {/* Embed */}
              <div data-reveal style={delay(80)} className="bento md:col-span-4">
                <div className="grid h-full items-center gap-6 sm:grid-cols-[1fr_1.2fr]">
                  <div>
                    <FeatureIcon icon={Code2} />
                    <h3 className="bento-title">Booking on your own website</h3>
                    <p className="bento-body">
                      Paste one line to embed your booking page, add a Book now button, or put your link in your email
                      signature.
                    </p>
                  </div>
                  <div className="overflow-hidden rounded-[14px] border border-line bg-white shadow-sm" aria-hidden>
                    <div className="flex items-center gap-1.5 border-b border-line bg-canvas px-3 py-2">
                      <span className="size-2.5 rounded-full bg-[#ff5f57]" />
                      <span className="size-2.5 rounded-full bg-[#febc2e]" />
                      <span className="size-2.5 rounded-full bg-[#28c840]" />
                      <span className="ml-2 rounded-full bg-white px-3 py-0.5 text-[11px] text-muted">
                        your-website.com
                      </span>
                    </div>
                    <div className="grid grid-cols-[1fr_1.3fr] gap-3 p-3">
                      <div className="space-y-1.5">
                        <span className="block h-2.5 w-3/4 rounded bg-ink/80" />
                        <span className="block h-2 w-full rounded bg-line" />
                        <span className="block h-2 w-5/6 rounded bg-line" />
                        <span className="block h-2 w-2/3 rounded bg-line" />
                        <span className="mt-3 block h-5 w-1/2 rounded-full bg-brand" />
                      </div>
                      <div className="rounded-[10px] border border-brand/40 p-2">
                        <span className="block h-2 w-1/2 rounded bg-ink/70" />
                        <div className="mt-2 grid grid-cols-3 gap-1">
                          {Array.from({ length: 9 }, (_, i) => (
                            <span key={i} className={`h-4 rounded ${i === 4 ? "bg-brand" : "bg-tint"}`} />
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Front desk */}
              <div data-reveal className="bento md:col-span-3">
                <FeatureIcon icon={Store} />
                <h3 className="bento-title">Front desk mode</h3>
                <p className="bento-body">Book walk-ins and phone calls in a few taps. Mark arrived, late or no-show.</p>
                <div className="mt-5 space-y-2">
                  {(
                    [
                      { f: "james", n: "James R.", t: "3:00 PM", s: "Arrived", c: "bg-success/15 text-success" },
                      { f: "claire", n: "Claire V.", t: "3:30 PM", s: "Running late", c: "bg-accent/25 text-ink" },
                    ] as const
                  ).map((r) => (
                    <div key={r.n} className="flex items-center gap-3 rounded-[12px] border border-line p-2.5">
                      <Avatar name={r.f} size={32} />
                      <span className="text-sm font-bold text-ink">{r.n}</span>
                      <span className="text-xs text-muted">{r.t}</span>
                      <span className={`ml-auto rounded-full px-2.5 py-1 text-xs font-bold ${r.c}`}>{r.s}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Holidays */}
              <div data-reveal style={delay(80)} className="bento md:col-span-3">
                <FeatureIcon icon={CalendarDays} />
                <h3 className="bento-title">Holidays done for you</h3>
                <p className="bento-body">
                  Public holidays for over 200 countries go on your calendar. Keep, move or remove each one.
                </p>
                <div className="mt-5 grid grid-cols-7 gap-1.5 text-center text-xs font-bold" aria-hidden>
                  {Array.from({ length: 14 }, (_, i) => {
                    const holiday = i === 4 || i === 11;
                    const off = i % 7 === 6;
                    return (
                      <span
                        key={i}
                        className={`rounded-[8px] py-2 ${
                          holiday ? "bg-accent text-ink" : off ? "bg-canvas text-muted/60" : "bg-tint text-ink"
                        }`}
                      >
                        {i + 1}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Smaller features */}
              {[
                {
                  icon: BellRing,
                  t: "Email reminders",
                  b: "A confirmation with a calendar invite, then a reminder the day before.",
                },
                { icon: MessageCircle, t: "WhatsApp, no fees", b: "Messages ready to send in one tap from your own WhatsApp." },
                { icon: Wallet, t: "Deposits", b: "Ask for a deposit on any service, in your own currency." },
              ].map((f, i) => (
                <div key={f.t} data-reveal style={delay(i * 80)} className="bento md:col-span-2">
                  <FeatureIcon icon={f.icon} />
                  <h3 className="bento-title">{f.t}</h3>
                  <p className="bento-body">{f.b}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* NEW */}
        <section id="new" className="scroll-mt-20 pb-20 sm:pb-28" data-testid="home-new-features">
          <div className="mx-auto max-w-6xl px-5">
            <div data-reveal className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="eyebrow text-brand">New in CalBuz</p>
                <h2 className="section-title text-ink">Your brand in the dashboard, a waiting list, gift cards, reviews and more</h2>
              </div>
              <Link href="/features" className="inline-flex items-center gap-1.5 font-bold text-brand hover:underline">
                All features <ArrowRight size={16} />
              </Link>
            </div>
            <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {all.slice(0, 9).map((f, i) => {
                const Icon = FEATURE_ICONS[f.slug] ?? Sparkles;
                return (
                  <li key={f.slug} data-reveal style={delay((i % 3) * 80)}>
                    <Link href={`/features/${f.slug}`} className="bento group block h-full">
                      <div className="flex items-center justify-between">
                        {f.brands ? <BrandTile brands={f.brands} /> : <FeatureIcon icon={Icon} />}
                        <span className={`badge ${f.plan === "Team" ? "bg-ink text-white" : "bg-tint text-brand"}`}>{f.plan === "Free" ? "All plans" : f.plan === "Pro" ? "Pro and Team" : f.plan}</span>
                      </div>
                      <h3 className="bento-title group-hover:text-brand">{f.name}</h3>
                      <p className="bento-body">{f.intro}</p>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <ul data-reveal className="mt-8 flex flex-wrap gap-3">
              {all.slice(9).map((f) => {
                const Icon = FEATURE_ICONS[f.slug] ?? Sparkles;
                return (
                  <li key={f.slug}>
                    <Link
                      href={`/features/${f.slug}`}
                      className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2.5 text-sm font-bold text-ink shadow-sm hover:border-brand hover:text-brand"
                    >
                      {f.brands ? <BrandLogo brand={f.brands[0]} size={18} /> : <Icon size={17} className="text-brand" />}
                      {f.name}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* WHO IT'S FOR */}
        <section id="who" className="scroll-mt-20 bg-canvas py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-5">
            <div data-reveal className="mx-auto max-w-2xl text-center">
              <p className="eyebrow text-brand">Made for</p>
              <h2 className="section-title text-ink">People whose time is the product</h2>
              <p className="mt-4 text-lg text-muted">A few ways to set CalBuz up. Example setups, not customer stories.</p>
            </div>
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {PERSONAS.map((p, i) => (
                <article
                  key={p.role}
                  data-reveal
                  style={delay(i * 90)}
                  className="group flex flex-col rounded-[22px] border border-line bg-white p-6 hover:shadow-[0_18px_50px_rgb(14_15_23/0.10)]"
                >
                  <div className="flex items-center gap-3">
                    <Avatar name={p.face} size={60} />
                    <div>
                      <p className="font-bold text-ink">{p.role}</p>
                      <p className="text-xs text-muted">{p.place}</p>
                    </div>
                  </div>
                  <p className="mt-5 flex-1 text-[15px] leading-relaxed text-ink/80">{p.quote}</p>
                  <div className="mt-5 flex items-center gap-3 rounded-[14px] bg-canvas p-3 transition-colors group-hover:bg-tint">
                    <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-brand">
                      <p.icon size={17} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">{p.service}</p>
                      <p className="text-xs text-muted">{p.price}</p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* STATS + INTEGRATIONS */}
        <section className="py-20 sm:py-24">
          <div className="mx-auto max-w-6xl px-5">
            <dl className="grid gap-8 rounded-[28px] bg-gradient-to-br from-brand to-brand-dark p-8 text-white sm:grid-cols-2 sm:p-12 lg:grid-cols-4">
              {STATS.map((s, i) => (
                <div key={s.label} data-reveal style={delay(i * 80)} className="flex flex-col-reverse justify-end">
                  <dt className="mt-2 text-[15px] text-white/80">{s.label}</dt>
                  <dd className="text-[48px] font-bold leading-none tracking-[-0.03em]">{s.value}</dd>
                </div>
              ))}
            </dl>

            <div data-reveal className="mt-16 text-center">
              <h2 className="text-2xl font-bold tracking-[-0.02em] text-ink sm:text-[30px]">
                Works with the tools you already use
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-muted">
                Free includes one Google or Outlook calendar. Connect Google Calendar to generate Meet links.
                Zoom and website embeds require Pro. <Link className="font-semibold text-brand" href="/help/calendar-sync">Calendar setup guide →</Link>
              </p>
              <ul className="mx-auto mt-8 flex max-w-3xl flex-wrap justify-center gap-3">
                {INTEGRATIONS.map((x) => (
                  <li
                    key={x.name}
                    className={`inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-bold ${
                      x.live ? "border-line bg-white text-ink shadow-sm" : "border-dashed border-line text-muted"
                    }`}
                  >
                    {x.brand ? <BrandLogo brand={x.brand} size={18} className={x.live ? "" : "opacity-60"} /> : x.live ? <Check size={15} className="text-success" /> : null}
                    {x.name}
                    {x.live ? null : (
                      <span className="rounded-full bg-canvas px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">
                        {x.unavailable ?? "Coming"}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* PRICING */}
        <section id="pricing" className="scroll-mt-20 bg-canvas py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-5">
            <div data-reveal className="mx-auto mb-10 max-w-2xl text-center">
              <p className="eyebrow text-brand">Pricing</p>
              <h2 className="section-title text-ink">Start free. Upgrade when you grow.</h2>
            </div>
            <Pricing plans={livePlans()} />
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 py-20 sm:py-28">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 lg:grid-cols-[1fr_1.6fr]">
            <div data-reveal>
              <p className="eyebrow text-brand">FAQ</p>
              <h2 className="section-title text-ink">Questions, answered</h2>
              <nav aria-label="Popular scheduling guides" className="mt-6 grid gap-3 text-base font-semibold text-brand [&_a:hover]:underline">
                <Link href="/help/appointment-scheduling-website">Add scheduling to your website →</Link>
                <Link href="/help/calendar-sync">Prevent double bookings →</Link>
                <Link href="/help/appointment-reminder-messages">Get appointment reminder templates →</Link>
                <Link href="/help">Browse all scheduling guides →</Link>
              </nav>
            </div>
            <div data-reveal style={delay(100)} className="divide-y divide-line border-y border-line">
              {FAQS.map((f) => (
                <details key={f.q} className="group py-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-bold text-ink [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-tint text-xl leading-none text-brand transition-transform duration-300 group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="mt-3 max-w-2xl leading-relaxed text-muted">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <ReviewCallout />

        <section className="px-5 pb-20 sm:pb-28">
          <div
            data-reveal
            className="relative mx-auto max-w-6xl overflow-hidden rounded-[32px] bg-brand px-6 py-16 text-center text-white sm:py-20"
          >
            <CalendarTiles />
            <div className="pointer-events-none absolute left-8 top-8 hidden animate-float sm:block">
              <Avatar name="sophie" size={72} ring />
            </div>
            <div className="pointer-events-none absolute right-10 top-10 hidden animate-float-slow sm:block">
              <Avatar name="james" size={60} ring />
            </div>
            <div className="pointer-events-none absolute bottom-8 left-[14%] hidden animate-float-slow lg:block">
              <Avatar name="nadia" size={52} ring />
            </div>
            <div className="pointer-events-none absolute bottom-10 right-[14%] hidden animate-float lg:block">
              <Avatar name="aisha" size={56} ring />
            </div>
            <h2 className="relative mx-auto max-w-2xl text-[34px] font-bold leading-tight tracking-[-0.03em] sm:text-[48px]">
              Your next client is looking for a time
            </h2>
            <p className="relative mt-4 text-lg text-white/80">Set up your booking page in five minutes. Free, no card.</p>
            <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Link href="/signup" className="btn h-13 bg-white px-8 text-[17px] text-ink hover:bg-tint">
                Create your free page <ArrowRight size={18} />
              </Link>
              <Link
                href="#how"
                className="btn h-13 border border-white/40 px-8 text-[17px] text-white hover:bg-white/10"
              >
                See an example
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">
              Online booking for appointment businesses, in every country, currency and time zone.
            </p>
            <nav aria-label="Compare scheduling apps" className="mt-4 grid gap-2 text-sm text-muted">
              <Link href="/blog/calendly-vs-calbuz" className="hover:text-brand">Calendly vs. CalBuz</Link>
              <Link href="/blog/tidycal-vs-calbuz" className="hover:text-brand">TidyCal vs. CalBuz</Link>
            </nav>
            <nav aria-label="CalBuz reviews" className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted">
              <a href={PROFILES.trustpilotWrite} target="_blank" rel="noopener" className="hover:text-brand">Review on Trustpilot</a>
              <a href={PROFILES.productHuntWrite} target="_blank" rel="noopener" className="hover:text-brand">Review on Product Hunt</a>
            </nav>
          </div>
          {FOOTER.map((col) => (
            <nav key={col.h} aria-label={col.h}>
              <p className="text-sm font-bold text-ink">{col.h}</p>
              <ul className="mt-4 space-y-2.5 text-sm text-muted">
                {col.l.map(([label, href]) => (
                  <li key={label}>
                    <Link href={href} className="hover:text-brand">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="border-t border-line">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-muted">
            <p className="flex items-center gap-4">
              <span>© 2026 CalBuz</span>
              <Link href="/privacy" className="hover:text-brand">Privacy policy</Link>
              <Link href="/terms" className="hover:text-brand">Terms of service</Link>
              <Link href="/refunds" className="hover:text-brand">Refund policy</Link>
            </p>
            <p className="flex items-center gap-1.5">
              <Globe size={13} /> Made for appointment businesses everywhere
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

function FeatureIcon({ icon: Icon }: { icon: typeof Globe }) {
  return (
    <span className="inline-flex size-11 items-center justify-center rounded-[12px] bg-tint text-brand">
      <Icon size={21} />
    </span>
  );
}

/**
 * The brand's calendar grid: the square from the C, repeated, each corner
 * rounded by a quarter of its width. Faded out behind the centred text.
 */
function CalendarTiles() {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full [mask-image:radial-gradient(ellipse_at_center,transparent_30%,black_75%)]"
    >
      <defs>
        <pattern id="cb-tiles" width="136" height="136" patternUnits="userSpaceOnUse" x="-20" y="-28">
          <rect x="8" y="8" width="120" height="120" rx="30" fill="none" stroke="rgb(255 255 255 / 0.18)" strokeWidth="1.5" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#cb-tiles)" />
    </svg>
  );
}
