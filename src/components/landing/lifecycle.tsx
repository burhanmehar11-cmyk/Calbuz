"use client";

import { useEffect, useRef, useState } from "react";
import {
  BellRing,
  CalendarCheck,
  Check,
  Copy,
  Link2,
  Mail,
  MessageCircle,
  RotateCcw,
  Star,
  Wallet,
} from "lucide-react";
import { Avatar, type FaceName } from "./avatar";

const TABS = [
  {
    key: "share",
    icon: Link2,
    title: "Share",
    heading: "Put your link everywhere clients find you",
    body: "One short link for your Instagram bio, WhatsApp status, Google profile and website. Or embed the booking page right on your site.",
  },
  {
    key: "book",
    icon: CalendarCheck,
    title: "Book",
    heading: "Clients pick a time that really is free",
    body: "Only open times show, in the client's own time zone. Buffers, breaks, holidays and staff hours are all taken into account.",
  },
  {
    key: "remind",
    icon: BellRing,
    title: "Remind",
    heading: "Reminders go out before every visit",
    body: "An email with a calendar invite as soon as they book, and a reminder the day before. WhatsApp messages are one tap away.",
  },
  {
    key: "pay",
    icon: Wallet,
    title: "Get paid",
    heading: "Take deposits so the chair isn't empty",
    body: "Ask for a deposit on the services that need one, in your own currency. Track what was paid at the visit, too.",
  },
  {
    key: "follow",
    icon: RotateCcw,
    title: "Follow up",
    heading: "Bring clients back again",
    body: "Every client's visits, notes and no-shows in one place. Send a rebook nudge in their language with one tap.",
  },
] as const;

const DURATION = 6000;

export function Lifecycle() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [cycle, setCycle] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read a browser-only setting once
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const running = visible && !paused && !reduced;

  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => {
      setActive((a) => (a + 1) % TABS.length);
      setCycle((c) => c + 1);
    }, DURATION);
    return () => clearTimeout(t);
  }, [running, active, cycle]);

  const tab = TABS[active];

  return (
    <div
      ref={root}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="mt-12"
    >
      <div role="tablist" aria-label="How CalBuz works" className="grid grid-cols-5 gap-1.5 sm:gap-3">
        {TABS.map((t, i) => {
          const on = i === active;
          return (
            <button
              key={t.key}
              role="tab"
              aria-selected={on}
              aria-controls="lifecycle-panel"
              onClick={() => {
                setActive(i);
                setCycle((c) => c + 1);
              }}
              className={`relative overflow-hidden rounded-[14px] px-1 pb-3 pt-3 text-center transition-colors sm:px-3 sm:text-left ${
                on ? "bg-white shadow-[0_8px_24px_rgb(11_37_69/0.08)]" : "hover:bg-white/60"
              }`}
            >
              <span className="flex flex-col items-center gap-1.5 sm:flex-row sm:gap-2">
                <span
                  className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full transition-colors ${
                    on ? "bg-brand text-white" : "bg-white text-muted"
                  }`}
                >
                  <t.icon size={16} />
                </span>
                <span className={`text-xs font-bold sm:text-[15px] ${on ? "text-ink" : "text-muted"}`}>{t.title}</span>
              </span>
              <span className="absolute inset-x-0 bottom-0 h-[3px] bg-line">
                {on ? (
                  <span
                    key={cycle}
                    className="block h-full origin-left bg-brand"
                    style={
                      running
                        ? { animation: `progress ${DURATION}ms linear both` }
                        : { transform: "scaleX(1)" }
                    }
                  />
                ) : null}
              </span>
            </button>
          );
        })}
      </div>

      <div
        id="lifecycle-panel"
        role="tabpanel"
        className="mt-6 grid items-center gap-8 rounded-[24px] bg-white p-6 shadow-[0_8px_30px_rgb(11_37_69/0.06)] sm:p-10 md:grid-cols-2"
      >
        <div key={`t-${active}`} className="animate-fade-up">
          <p className="text-sm font-bold uppercase tracking-[0.08em] text-brand">
            Step {active + 1} of {TABS.length}
          </p>
          <h3 className="mt-2 text-2xl font-extrabold tracking-[-0.02em] text-ink sm:text-[28px]">{tab.heading}</h3>
          <p className="mt-3 text-[17px] leading-relaxed text-muted">{tab.body}</p>
        </div>
        <div key={`p-${active}`} className="animate-fade-up rounded-[18px] bg-canvas p-5 sm:p-6">
          <Panel k={tab.key} />
        </div>
      </div>
    </div>
  );
}

function Panel({ k }: { k: (typeof TABS)[number]["key"] }) {
  switch (k) {
    case "share":
      return (
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-[12px] border border-line bg-white p-2 pl-4">
            <span className="truncate text-[15px] font-semibold text-ink">calbuz.app/glow-studio</span>
            <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-brand px-3.5 py-2 text-sm font-bold text-white">
              <Copy size={14} /> Copy
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-xs font-semibold text-ink">
            {["Instagram bio", "WhatsApp", "Website"].map((x, i) => (
              <div
                key={x}
                className="animate-pop rounded-[12px] border border-line bg-white px-2 py-3"
                style={{ animationDelay: `${200 + i * 150}ms` }}
              >
                {x}
              </div>
            ))}
          </div>
          <pre className="overflow-hidden rounded-[12px] bg-ink p-3 text-[11px] leading-relaxed text-white/80">
            {`<iframe src="calbuz.app/glow-studio"\n  width="100%" height="720"></iframe>`}
          </pre>
        </div>
      );
    case "book":
      return (
        <div className="space-y-2.5">
          {[
            { who: "sophie", name: "Sophie K.", t: "10:00 AM", s: "Signature facial" },
            { who: "james", name: "James M.", t: "11:30 AM", s: "Haircut" },
            { who: "nadia", name: "Nadia O.", t: "2:00 PM", s: "Braids" },
          ].map((b, i) => (
            <div
              key={b.name}
              className="flex animate-fade-up items-center gap-3 rounded-[12px] border border-line bg-white p-3"
              style={{ animationDelay: `${i * 180}ms` }}
            >
              <Avatar name={b.who as FaceName} size={40} />
              <div className="min-w-0">
                <p className="text-sm font-bold text-ink">{b.name}</p>
                <p className="truncate text-xs text-muted">{b.s}</p>
              </div>
              <span className="ml-auto rounded-full bg-tint px-2.5 py-1 text-xs font-bold text-brand">{b.t}</span>
            </div>
          ))}
        </div>
      );
    case "remind":
      return (
        <div className="space-y-3">
          <div className="animate-fade-up rounded-[12px] border border-line bg-white p-4">
            <p className="flex items-center gap-2 text-xs font-semibold text-muted">
              <Mail size={14} className="text-brand" /> Email · sent just now
            </p>
            <p className="mt-1.5 text-sm font-bold text-ink">See you tomorrow at 10:00 AM</p>
            <p className="text-xs text-muted">Signature facial at Glow Studio · Add to calendar</p>
          </div>
          <div
            className="ml-auto max-w-[85%] animate-fade-up rounded-[14px] rounded-br-[4px] bg-[#dcf8c6] p-3 text-sm text-ink"
            style={{ animationDelay: "350ms" }}
          >
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#128c7e]">
              <MessageCircle size={13} /> WhatsApp
            </p>
            Hi Sophie, a reminder of your facial tomorrow at 10:00 AM. Reply here to change it.
            <span className="mt-1 flex justify-end text-[10px] text-muted">09:00 ✓✓</span>
          </div>
        </div>
      );
    case "pay":
      return (
        <div className="space-y-3">
          <div className="rounded-[12px] border border-line bg-white p-4">
            <div className="flex items-center justify-between text-sm">
              <span className="font-bold text-ink">Deposit for Signature facial</span>
              <span className="font-extrabold text-ink">$10.00</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-tint">
              <span className="block h-full w-full origin-left animate-[progress_1.4s_ease-out_both] bg-success" />
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-success">
              <Check size={14} /> Paid · rest due at the visit ($35.00)
            </p>
          </div>
          <div className="grid grid-cols-4 gap-2 text-center text-xs font-bold text-ink">
            {["$ USD", "£ GBP", "€ EUR", "Rs PKR"].map((c, i) => (
              <span
                key={c}
                className="animate-pop rounded-full border border-line bg-white py-2"
                style={{ animationDelay: `${300 + i * 120}ms` }}
              >
                {c}
              </span>
            ))}
          </div>
        </div>
      );
    case "follow":
      return (
        <div className="space-y-3">
          <div className="flex items-center gap-3 rounded-[12px] border border-line bg-white p-3">
            <Avatar name="aisha" size={44} />
            <div>
              <p className="text-sm font-bold text-ink">Aisha A.</p>
              <p className="text-xs text-muted">6 visits · last one 5 weeks ago</p>
            </div>
            <span className="ml-auto flex text-accent">
              {Array.from({ length: 5 }, (_, i) => (
                <Star key={i} size={13} className="fill-current" />
              ))}
            </span>
          </div>
          <div className="animate-fade-up rounded-[12px] bg-brand p-4 text-white" style={{ animationDelay: "250ms" }}>
            <p className="text-sm font-bold">Time for your next visit?</p>
            <p className="mt-0.5 text-xs text-white/80">A rebook nudge with your booking link, ready to send.</p>
            <span className="mt-3 inline-flex rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-brand">
              Send on WhatsApp
            </span>
          </div>
        </div>
      );
  }
}
