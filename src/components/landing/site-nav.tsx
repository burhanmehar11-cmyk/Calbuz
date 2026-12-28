"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BellRing,
  Briefcase,
  CalendarClock,
  ChevronDown,
  Code2,
  Dumbbell,
  GraduationCap,
  HeartPulse,
  Menu,
  Scissors,
  Smartphone,
  Store,
  Wallet,
  X,
} from "lucide-react";
import { Logo } from "@/components/logo";

const MENUS = [
  {
    label: "Product",
    items: [
      { icon: CalendarClock, title: "Scheduling", body: "Booking pages, hours, buffers, time zones", href: "/help/how-calbuz-works" },
      { icon: BellRing, title: "Reminders", body: "Email and WhatsApp, before every visit", href: "/features/whatsapp-reminders" },
      { icon: Wallet, title: "Payments", body: "Deposits and pay at visit, any currency", href: "/#features" },
      { icon: Store, title: "Front desk", body: "Walk-ins, check-in and no-shows", href: "/#features" },
      { icon: Code2, title: "Website embed", body: "Booking on your own site", href: "/help/appointment-scheduling-website" },
      { icon: Smartphone, title: "Phone app", body: "On your home screen, iPhone or Android", href: "/features/phone-app" },
    ],
  },
  {
    label: "Solutions",
    items: [
      { icon: Scissors, title: "Salons and spas", body: "Staff, services and deposits", href: "/solutions/salons-and-spas" },
      { icon: HeartPulse, title: "Clinics and therapy", body: "Intake questions and reminders", href: "/solutions/clinics" },
      { icon: GraduationCap, title: "Tutors and teachers", body: "Classes and students abroad", href: "/solutions/tutors" },
      { icon: Briefcase, title: "Coaches and consultants", body: "Paid calls and one-time links", href: "/solutions/coaches-and-consultants" },
      { icon: Dumbbell, title: "Fitness studios", body: "Group sessions with seats", href: "/solutions/fitness-studios" },
    ],
  },
] as const;

export function SiteNav() {
  const [open, setOpen] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(null);
        setMobile(false);
      }
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <header
      className={`sticky top-0 z-40 transition-[background,box-shadow] duration-300 ${
        scrolled || mobile ? "bg-white/90 shadow-[0_1px_0_rgb(14_15_23/0.08)] backdrop-blur-md" : "bg-transparent"
      }`}
    >
      <div ref={ref} className="mx-auto flex max-w-7xl items-center justify-between px-5 py-3.5">
        <Link href="/" aria-label="CalBuz home">
          <Logo />
        </Link>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {MENUS.map((m) => (
            <div key={m.label} className="relative" onMouseEnter={() => setOpen(m.label)} onMouseLeave={() => setOpen(null)}>
              <button
                type="button"
                className="flex items-center gap-1 rounded-full px-4 py-2 text-[15px] font-semibold text-ink hover:bg-tint"
                aria-expanded={open === m.label}
                onClick={() => setOpen(open === m.label ? null : m.label)}
              >
                {m.label}
                <ChevronDown size={16} className={`transition-transform ${open === m.label ? "rotate-180" : ""}`} />
              </button>
              {open === m.label ? (
                <div className="absolute left-1/2 top-full w-[560px] -translate-x-1/2 pt-3">
                  <div className="grid animate-pop grid-cols-2 gap-1 rounded-[20px] border border-line bg-white p-3 shadow-[0_24px_60px_rgb(14_15_23/0.16)]">
                    {m.items.map(({ icon: Icon, title, body, href }) => (
                      <Link
                        key={title}
                        href={href}
                        onClick={() => setOpen(null)}
                        className="flex gap-3 rounded-[14px] p-3 transition-colors hover:bg-canvas"
                      >
                        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-tint text-brand">
                          <Icon size={19} />
                        </span>
                        <span>
                          <span className="block font-semibold text-ink">{title}</span>
                          <span className="block text-sm text-muted">{body}</span>
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ))}
          <Link href="/pricing" className="rounded-full px-4 py-2 text-[15px] font-semibold text-ink hover:bg-tint">
            Pricing
          </Link>
          <Link href="/help" className="rounded-full px-4 py-2 text-[15px] font-semibold text-ink hover:bg-tint">Guides</Link>
          <Link href="/blog" className="rounded-full px-4 py-2 text-[15px] font-semibold text-ink hover:bg-tint">Blog</Link>
          <Link href="/#faq" className="rounded-full px-4 py-2 text-[15px] font-semibold text-ink hover:bg-tint">
            FAQ
          </Link>
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          <Link href="/login" className="rounded-full px-4 py-2 text-[15px] font-semibold text-ink hover:bg-tint">
            Log in
          </Link>
          <Link href="/signup" className="btn-primary">
            Get started
          </Link>
        </div>

        <button
          type="button"
          className="inline-flex size-11 items-center justify-center rounded-full text-ink hover:bg-tint lg:hidden"
          aria-label={mobile ? "Close menu" : "Open menu"}
          aria-expanded={mobile}
          onClick={() => setMobile(!mobile)}
        >
          {mobile ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {mobile ? (
        <div className="max-h-[calc(100vh-64px)] overflow-y-auto border-t border-line bg-white px-5 pb-6 lg:hidden">
          {MENUS.map((m) => (
            <div key={m.label} className="border-b border-line py-4">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">{m.label}</p>
              {m.items.map(({ icon: Icon, title, href }) => (
                <Link key={title} href={href} onClick={() => setMobile(false)} className="flex items-center gap-3 py-2 font-semibold text-ink">
                  <Icon size={18} className="text-brand" /> {title}
                </Link>
              ))}
            </div>
          ))}
          <Link href="/pricing" onClick={() => setMobile(false)} className="block border-b border-line py-4 font-semibold text-ink">
            Pricing
          </Link>
          <Link href="/help" onClick={() => setMobile(false)} className="block border-b border-line py-4 font-semibold text-ink">Scheduling guides</Link>
          <Link href="/blog" onClick={() => setMobile(false)} className="block border-b border-line py-4 font-semibold text-ink">Blog</Link>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <Link href="/login" className="btn-secondary">Log in</Link>
            <Link href="/signup" className="btn-primary">Get started</Link>
          </div>
        </div>
      ) : null}
    </header>
  );
}
