"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { Check, Sparkles } from "lucide-react";

const PLANS = [
  {
    name: "Free",
    monthly: 0,
    who: "For one person getting started",
    cta: "Start free",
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
    monthly: 8,
    who: "For one person, fully branded",
    cta: "Try Pro",
    highlight: true,
    points: [
      "Everything in Free",
      "No CalBuz badge",
      "Deposits and pay-at-visit tracking",
      "Your own message templates",
      "Packages and calendar sync (coming)",
    ],
  },
  {
    name: "Team",
    monthly: 16,
    who: "Salons, clinics and studios, up to 5 staff",
    cta: "Try Team",
    points: [
      "Everything in Pro",
      "Staff, each with their own services",
      "Book with anyone available",
      "Front desk and walk-ins",
      "Round robin and roles (coming)",
    ],
  },
];

export function Pricing() {
  const [yearly, setYearly] = useState(false);

  return (
    <div>
      <div className="flex justify-center">
        <div className="relative inline-flex rounded-full border border-line bg-white p-1 text-sm font-bold">
          {(["Monthly", "Yearly"] as const).map((label) => {
            const on = (label === "Yearly") === yearly;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={on}
                onClick={() => setYearly(label === "Yearly")}
                className={`relative rounded-full px-5 py-2 transition-colors ${on ? "bg-ink text-white" : "text-muted hover:text-ink"}`}
              >
                {label}
              </button>
            );
          })}
          <span className="absolute -right-3 -top-3 rotate-6 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-ink shadow">
            2 months free
          </span>
        </div>
      </div>

      <div className="mt-10 grid gap-5 md:grid-cols-3">
        {PLANS.map((p, i) => {
          const price = yearly ? p.monthly * 10 : p.monthly;
          return (
            <div
              key={p.name}
              data-reveal
              style={{ "--reveal-delay": `${i * 90}ms` } as CSSProperties}
              className={`relative flex flex-col rounded-[22px] border p-7 transition-shadow hover:shadow-[0_18px_50px_rgb(14_15_23/0.10)] ${
                p.highlight ? "border-brand bg-white shadow-[0_18px_50px_rgb(10_100_245/0.16)] md:-translate-y-3" : "border-line bg-white"
              }`}
            >
              {p.highlight ? (
                <span className="absolute -top-3.5 left-7 inline-flex items-center gap-1 rounded-full bg-brand px-3 py-1 text-xs font-bold text-white">
                  <Sparkles size={12} /> Most popular
                </span>
              ) : null}
              <p className="text-lg font-bold text-ink">{p.name}</p>
              <p className="mt-1 text-sm text-muted">{p.who}</p>
              <p className="mt-5 flex items-end gap-1.5">
                <span key={`${p.name}-${yearly}`} className="animate-pop text-5xl font-bold tracking-[-0.03em] text-ink">
                  ${price}
                </span>
                <span className="pb-1.5 text-sm font-medium text-muted">
                  {p.monthly === 0 ? "forever" : yearly ? "per year" : "per month"}
                </span>
              </p>
              <p className="mt-1 h-5 text-xs font-semibold text-success">
                {yearly && p.monthly > 0 ? `You save $${p.monthly * 2} a year` : ""}
              </p>
              <Link href="/signup" className={`${p.highlight ? "btn-primary" : "btn-secondary"} mt-5 w-full`}>
                {p.cta}
              </Link>
              <ul className="mt-6 space-y-3 text-[15px]">
                {p.points.map((pt) => (
                  <li key={pt} className="flex gap-2.5">
                    <Check size={18} className="mt-0.5 shrink-0 text-brand" />
                    <span className={pt.endsWith("(coming)") ? "text-muted" : "text-ink"}>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <p className="mt-6 text-center text-sm text-muted">
        Prices in US dollars. Lower local prices in many countries, shown in your currency at checkout.
        <br />
        Paid plans renew until you cancel. Cancel any time, with a 14-day money-back guarantee (
        <Link href="/refunds" className="font-semibold text-brand">
          refund policy
        </Link>
        ).
      </p>
    </div>
  );
}
