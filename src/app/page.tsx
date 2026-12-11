import Link from "next/link";
import {
  BellRing,
  CalendarCheck,
  Check,
  Clock,
  Code2,
  Globe,
  Link2,
  ListChecks,
  MessageCircle,
  Store,
  UserX,
  Wallet,
} from "lucide-react";
import { Logo } from "@/components/logo";

const steps = [
  { title: "Create your page", body: "Name, country and hours. Your booking link is live straight away." },
  { title: "Add your services", body: "Length, price, deposit and who does it. Free or paid, one-to-one or classes." },
  { title: "Share the link", body: "Instagram bio, WhatsApp, Google profile, your website. Clients pick a time." },
];

const features = [
  {
    icon: Globe,
    title: "Every time zone",
    body: "Clients see times in their own zone, in am/pm or 24-hour. You see them in yours.",
  },
  {
    icon: MessageCircle,
    title: "WhatsApp or email, your choice",
    body: "Ask for a phone number first where clients live on WhatsApp, or email first where they don't.",
  },
  {
    icon: BellRing,
    title: "Reminders that cut no-shows",
    body: "Automatic email confirmations with a calendar file, reminders the day before, and a one-tap WhatsApp queue.",
  },
  {
    icon: Wallet,
    title: "Deposits in any currency",
    body: "Ask for a deposit, full price or pay at visit. 150+ currencies. Card checkout is coming.",
  },
  {
    icon: ListChecks,
    title: "Your own questions",
    body: "Ask what you need to know before the visit: short answers, paragraphs or a list to pick from.",
  },
  {
    icon: Link2,
    title: "One-time links",
    body: "Send a VIP a link that works for one booking, even for services you keep off your page.",
  },
  {
    icon: Code2,
    title: "On your website",
    body: "Copy a snippet to show booking on WordPress, Wix, Squarespace or Shopify, or add a Book now button.",
  },
  {
    icon: Store,
    title: "Front desk mode",
    body: "Book walk-ins and phone calls in a few taps. Mark arrived, late or no-show, and take payment.",
  },
  {
    icon: CalendarCheck,
    title: "Holidays done for you",
    body: "Public holidays for 200+ countries are added to your calendar. Keep, move or remove each one.",
  },
];

const plans = [
  {
    name: "Free",
    price: "$0",
    note: "forever",
    who: "1 person",
    points: [
      "Unlimited services and bookings",
      "Email confirmations and reminders",
      "WhatsApp links and reminder queue",
      "Custom questions and one-time links",
      "Small CalBuz badge",
    ],
  },
  {
    name: "Pro",
    price: "$8",
    note: "per month",
    who: "1 person",
    points: [
      "Everything in Free",
      "No CalBuz badge",
      "Deposits and pay-at-visit tracking",
      "Your own message templates",
      "Packages and calendar sync (coming)",
    ],
    highlight: true,
  },
  {
    name: "Team",
    price: "$16",
    note: "per month, up to 5 staff",
    who: "Salons, clinics, studios",
    points: [
      "Everything in Pro",
      "Staff, each with their own services",
      "Book with anyone available",
      "Front desk and walk-ins",
      "Round robin and roles (coming)",
    ],
  },
];

const faqs = [
  {
    q: "Is it really free?",
    a: "Yes. One person can take unlimited bookings with email reminders and WhatsApp links at no cost. Pay only to remove the badge or add staff.",
  },
  {
    q: "Do my clients need an account?",
    a: "No. They pick a time and give their name and a phone number or email. That's it.",
  },
  {
    q: "Is there a local price in my country?",
    a: "Yes. Prices are lower in many countries and shown in your currency at checkout. In Pakistan, Pro is Rs 1,500 a month.",
  },
  {
    q: "Can I move from another booking tool?",
    a: "Yes. Recreate your services in a few minutes and share your new link. An importer is on the way.",
  },
];

export default function Home() {
  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-20 border-b border-line/60 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
          <Logo />
          <nav className="flex items-center gap-1 sm:gap-2">
            <a href="#features" className="btn-ghost btn-sm hidden text-ink sm:inline-flex">
              Features
            </a>
            <a href="#pricing" className="btn-ghost btn-sm hidden text-ink sm:inline-flex">
              Pricing
            </a>
            <Link href="/login" className="btn-ghost btn-sm text-ink">
              Log in
            </Link>
            <Link href="/signup" className="btn-primary btn-sm">
              Start free
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="bg-gradient-to-b from-tint/70 to-white">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-14 md:grid-cols-[1.1fr_1fr] md:pt-20">
            <div>
              <h1 className="text-[42px] font-extrabold leading-[1.04] tracking-[-0.025em] text-ink md:text-[60px]">
                Get booked.
                <br />
                <span className="text-brand">Skip the back-and-forth.</span>
              </h1>
              <p className="mt-5 max-w-xl text-lg text-muted">
                One link where clients pick a time, answer your questions and get reminded, in their own time zone.
                Built for salons, clinics, tutors, coaches and consultants, anywhere.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/signup" className="btn-primary px-7">
                  Create your free page
                </Link>
                <Link href="/glow-salon" className="btn-secondary">
                  See a live example
                </Link>
              </div>
              <p className="mt-4 text-sm text-muted">No card needed · Ready in 5 minutes · Works on any phone</p>
            </div>

            <div className="relative mx-auto w-full max-w-sm">
              <div className="card p-5">
                <p className="text-sm font-semibold text-muted">Glow Studio</p>
                <p className="mt-0.5 text-lg font-extrabold">Signature facial</p>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
                  <Clock size={14} /> 60 min · $45
                </p>
                <p className="mt-4 text-sm font-semibold">Thu, 17 Dec</p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {["9:00", "10:30", "1:00", "2:30", "4:00", "5:30"].map((t, i) => (
                    <span
                      key={t}
                      className={`rounded-full border py-2 text-center text-sm font-semibold ${
                        i === 2 ? "border-brand bg-brand text-white" : "border-line"
                      }`}
                    >
                      {t}
                    </span>
                  ))}
                </div>
                <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
                  <Globe size={13} /> Times in Europe / London
                </p>
              </div>
              <div className="card absolute -bottom-8 -left-6 hidden w-60 p-3.5 sm:block">
                <p className="flex items-center gap-2 text-sm font-bold">
                  <span className="inline-flex size-6 items-center justify-center rounded-full bg-success/15 text-success">
                    <Check size={14} />
                  </span>
                  New booking
                </p>
                <p className="mt-1 text-xs text-muted">Sara K. · Thu 1:00 PM · deposit $10 paid</p>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-center text-[30px] font-extrabold tracking-[-0.015em]">Live in three steps</h2>
          <ol className="mt-10 grid gap-6 md:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.title} className="rounded-[16px] border border-line p-6">
                <span className="inline-flex size-9 items-center justify-center rounded-full bg-brand text-sm font-extrabold text-white">
                  {i + 1}
                </span>
                <h3 className="mt-4 text-lg font-bold">{s.title}</h3>
                <p className="mt-1 text-[15px] text-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="features" className="bg-canvas py-20">
          <div className="mx-auto max-w-6xl px-5">
            <h2 className="text-[30px] font-extrabold tracking-[-0.015em]">Everything a booking needs</h2>
            <p className="mt-2 max-w-2xl text-muted">
              The scheduling tools busy professionals expect, plus the things local businesses actually ask for.
            </p>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {features.map(({ icon: Icon, title, body }) => (
                <div key={title} className="rounded-[16px] border border-line bg-white p-6">
                  <span className="inline-flex size-10 items-center justify-center rounded-[12px] bg-tint text-brand">
                    <Icon size={20} />
                  </span>
                  <h3 className="mt-4 font-bold">{title}</h3>
                  <p className="mt-1 text-[15px] text-muted">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-20">
          <div className="grid items-center gap-10 md:grid-cols-2">
            <div>
              <h2 className="text-[30px] font-extrabold tracking-[-0.015em]">Fewer empty chairs</h2>
              <p className="mt-3 text-muted">
                Every client gets a confirmation and a calendar file. The day before, they get a reminder by email, and
                you can send a WhatsApp reminder in one tap. Mark no-shows, and see who misses appointments before you
                book them again.
              </p>
              <ul className="mt-5 space-y-2 text-[15px]">
                {["Confirmation with calendar file", "Reminder the day before", "Deposits to hold the time", "No-show history per client"].map((t) => (
                  <li key={t} className="flex gap-2">
                    <Check size={18} className="mt-0.5 shrink-0 text-brand" /> {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="card p-5">
              <div className="flex items-center justify-between">
                <p className="font-bold">Tomorrow&rsquo;s reminders</p>
                <span className="badge bg-accent text-ink">3 to send</span>
              </div>
              <ul className="mt-4 space-y-3">
                {[
                  ["Hira", "Haircut", "10:30 AM", "whatsapp"],
                  ["Lucas", "Consultation", "1:00 PM", "email"],
                  ["Amara", "Yoga class", "4:00 PM", "whatsapp"],
                ].map(([name, service, time, via]) => (
                  <li key={name} className="flex items-center justify-between rounded-[10px] bg-canvas px-3 py-2.5">
                    <div>
                      <p className="font-semibold">{name}</p>
                      <p className="text-sm text-muted">
                        {service} · {time}
                      </p>
                    </div>
                    {via === "whatsapp" ? (
                      <span className="btn-whatsapp btn-sm pointer-events-none">
                        <MessageCircle size={16} /> Send
                      </span>
                    ) : (
                      <span className="badge bg-success/10 text-success">Emailed</span>
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
                <UserX size={13} /> Zainab has missed 2 visits
              </p>
            </div>
          </div>
        </section>

        <section className="bg-canvas py-20" id="pricing">
          <div className="mx-auto max-w-6xl px-5">
            <h2 className="text-center text-[30px] font-extrabold tracking-[-0.015em]">Simple pricing</h2>
            <p className="mt-2 text-center text-muted">
              Start free. Upgrade when you grow. Local prices in many countries, shown in your currency.
            </p>
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {plans.map((p) => (
                <div
                  key={p.name}
                  className={`relative rounded-[16px] border bg-white p-7 ${p.highlight ? "border-brand shadow-[0_8px_30px_rgb(10_100_245/0.12)]" : "border-line"}`}
                >
                  {p.highlight ? (
                    <span className="badge absolute -top-3 left-7 bg-brand text-white">Most popular</span>
                  ) : null}
                  <p className="font-bold">{p.name}</p>
                  <p className="mt-3 text-4xl font-extrabold">
                    {p.price}
                    <span className="ml-1 text-base font-medium text-muted">{p.note}</span>
                  </p>
                  <p className="mt-1 text-sm text-muted">{p.who}</p>
                  <Link href="/signup" className={`${p.highlight ? "btn-primary" : "btn-secondary"} mt-6 w-full`}>
                    {p.name === "Free" ? "Start free" : `Try ${p.name}`}
                  </Link>
                  <ul className="mt-6 space-y-2.5 text-[15px]">
                    {p.points.map((pt) => (
                      <li key={pt} className="flex gap-2">
                        <Check size={18} className="mt-0.5 shrink-0 text-brand" />
                        {pt}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-5 py-20">
          <h2 className="text-center text-[30px] font-extrabold tracking-[-0.015em]">Questions</h2>
          <div className="mt-8 divide-y divide-line rounded-[16px] border border-line">
            {faqs.map((f) => (
              <details key={f.q} className="group p-5">
                <summary className="cursor-pointer list-none font-bold marker:hidden">
                  {f.q}
                  <span className="float-right text-brand transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="px-5 pb-20">
          <div className="mx-auto max-w-6xl rounded-[24px] bg-ink px-6 py-14 text-center text-white">
            <h2 className="text-[30px] font-extrabold tracking-[-0.015em]">Your next client is looking for a time</h2>
            <p className="mt-2 text-white/70">Set up your booking page in five minutes. Free.</p>
            <Link href="/signup" className="btn mt-7 bg-white px-7 text-ink hover:bg-tint">
              Create your free page
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 text-sm text-muted">
          <Logo />
          <nav className="flex gap-5">
            <a href="#features" className="hover:text-ink">Features</a>
            <a href="#pricing" className="hover:text-ink">Pricing</a>
            <Link href="/login" className="hover:text-ink">Log in</Link>
          </nav>
          <p>© 2026 CalBuz</p>
        </div>
      </footer>
    </div>
  );
}
