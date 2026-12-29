"use client";

import { useCallback, useEffect, useLayoutEffect, useState, useTransition } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { finishTour } from "./shell-actions";

type Step = { target?: string; title: string; body: string };

const STEPS = (name: string, place: string): Step[] => [
  {
    title: name ? `Welcome to ${place}, ${name}!` : `Welcome to ${place}!`,
    body: "Here's a one-minute look around, so you know where everything lives. You can skip it and take it again any time from the ? menu.",
  },
  { target: "nav:/app/services", title: "Scheduling", body: "Your services and booking links. Set the price, length and who does it. Each one gets its own link." },
  { target: "nav:/app/settings/hours", title: "Availability", body: "Your working hours, breaks and days off, under Booking setup. Clients can only book inside them." },
  { target: "nav:/app/bookings", title: "Bookings", body: "Every appointment: upcoming, ones waiting for your approval, payments to check, past and cancelled." },
  { target: "nav:/app/calendar", title: "Calendar", body: "Your bookings by day and week, with your connected calendars alongside." },
  { target: "create", title: "Create", body: "Add a service, a one-time link, a walk-in booking or time off from here." },
  { target: "booking-page", title: "Your booking page", body: "This is what clients see. Share its link on WhatsApp, Instagram or your website." },
  { target: "nav:/app/integrations", title: "Integrations", body: "Under Grow. Connect Google or Outlook Calendar, Zoom, and how clients pay you." },
  { target: "notifications", title: "Notifications", body: "New bookings, cancellations, payments and replies from our team show up here." },
  { target: "nav:/app/support", title: "Help is close by", body: "Questions? Help & support has instant answers, and a real person answers if you message our team." },
];

type Box = { top: number; left: number; width: number; height: number };

function find(target?: string): HTMLElement | null {
  if (!target) return null;
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour~="${target}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

/** Shown once to new accounts, starting on the Today page; not modal, so the dashboard stays usable behind it. */
export function DashboardTour({ name, place }: { name: string; place: string }) {
  return usePathname() === "/app" ? <Tour name={name} place={place} /> : null;
}

function Tour({ name, place }: { name: string; place: string }) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [gone, setGone] = useState(false);
  const [, start] = useTransition();

  // Only the steps whose spot is on screen at this size (the phone layout has no sidebar).
  useEffect(() => {
    const t = window.setTimeout(() => setSteps(STEPS(name, place).filter((s) => !s.target || find(s.target))), 300);
    return () => window.clearTimeout(t);
  }, [name, place]);

  const step = steps[i];
  const measure = useCallback(() => {
    const el = find(step?.target);
    if (!el) return setBox(null);
    const r = el.getBoundingClientRect();
    setBox({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [step]);

  useLayoutEffect(() => {
    find(step?.target)?.scrollIntoView({ block: "nearest" });
    const frame = window.requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [measure, step]);

  const done = () => {
    setGone(true);
    start(async () => {
      await finishTour();
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && done();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (gone || !step) return null;
  const last = i === steps.length - 1;

  // Beside a sidebar item, under a top-bar item, or centred at the bottom with no spot.
  const W = 320;
  let pos: React.CSSProperties;
  if (!box) pos = { left: "50%", bottom: 96, transform: "translateX(-50%)" };
  else if (box.left + box.width + W + 24 < window.innerWidth && box.left < 300)
    pos = { left: box.left + box.width + 16, top: Math.max(12, Math.min(box.top - 8, window.innerHeight - 260)) };
  else pos = { top: box.top + box.height + 12, left: Math.max(12, Math.min(box.left + box.width - W, window.innerWidth - W - 12)) };

  return (
    <>
      {box ? (
        <div
          aria-hidden
          className="pointer-events-none fixed z-[60] rounded-[12px] ring-4 ring-brand/70 transition-all duration-200"
          style={{ top: box.top - 4, left: box.left - 4, width: box.width + 8, height: box.height + 8 }}
        />
      ) : null}
      <div
        role="dialog"
        aria-label="Dashboard tour"
        data-testid="tour"
        className="fixed z-[61] w-[min(320px,calc(100vw-24px))] animate-pop rounded-[16px] border border-line bg-surface p-4 shadow-[0_18px_50px_rgb(14_15_23/0.22)]"
        style={pos}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-brand">
            {i + 1} of {steps.length}
          </p>
          <button type="button" onClick={done} aria-label="Close tour" className="-m-1 rounded-full p-1 text-muted hover:text-ink">
            <X size={16} />
          </button>
        </div>
        <h2 className="mt-1 text-[17px] font-bold text-ink">{step.title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">{step.body}</p>
        <div className="mt-4 flex items-center justify-between gap-2">
          <button type="button" onClick={done} className="btn-ghost btn-sm text-muted">
            Skip tour
          </button>
          <div className="flex gap-2">
            {i > 0 ? (
              <button type="button" onClick={() => setI(i - 1)} className="btn-secondary btn-sm">
                Back
              </button>
            ) : null}
            <button type="button" onClick={() => (last ? done() : setI(i + 1))} className="btn-primary btn-sm">
              {last ? "Done" : i === 0 ? "Show me" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
