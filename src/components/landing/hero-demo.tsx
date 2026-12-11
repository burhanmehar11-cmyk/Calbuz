"use client";

import { useEffect, useState } from "react";
import { BellRing, CalendarCheck, Check, Clock, Globe, MousePointer2, Wallet } from "lucide-react";
import { Avatar, AvatarStack } from "./avatar";

const DAYS = [
  { d: "Mon", n: 14 },
  { d: "Tue", n: 15 },
  { d: "Wed", n: 16 },
  { d: "Thu", n: 17 },
  { d: "Fri", n: 18 },
];
const TIMES = ["9:00", "10:30", "1:00", "2:30", "4:00", "5:30"];
const NAME = "Sara Khan";

// pick date → pick time → details → booked → reminder
const STEP_MS = [1500, 1500, 2200, 2000, 2600];

export function HeroDemo() {
  const [step, setStep] = useState(0);
  const [typed, setTyped] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- show the finished state, no animation
      setStep(4);
      return;
    }
    const t = setTimeout(() => setStep((s) => (s + 1) % STEP_MS.length), STEP_MS[step]);
    return () => clearTimeout(t);
  }, [step]);

  // Type the client's name during the details step.
  useEffect(() => {
    if (step !== 2) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restart typing for this step
    setTyped(0);
    const t = setInterval(() => setTyped((n) => (n >= NAME.length ? n : n + 1)), 110);
    return () => clearInterval(t);
  }, [step]);

  const dateChosen = step >= 0;
  const timeChosen = step >= 1;
  const booked = step >= 3;

  return (
    <div className="relative mx-auto w-full max-w-[460px]" aria-label="Animated preview of a client booking" role="img">
      {/* soft glow */}
      <div className="absolute -inset-10 -z-10 rounded-full bg-gradient-to-br from-brand/25 via-tint to-iris/30 blur-3xl" />

      <div className="relative overflow-hidden rounded-[24px] border border-line bg-white shadow-[0_30px_80px_rgb(14_15_23/0.18)]">
        {/* header */}
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <Avatar name="aisha" size={40} />
          <div className="min-w-0">
            <p className="text-sm text-muted">Glow Studio</p>
            <p className="font-bold leading-tight text-ink">Signature facial</p>
          </div>
          <span className="ml-auto flex items-center gap-1 text-sm text-muted">
            <Clock size={14} /> 60 min
          </span>
        </div>

        <div className="relative min-h-[300px] p-5">
          {!booked ? (
            step < 2 ? (
              <div key="pick" className="animate-fade-up">
                <p className="text-sm font-semibold text-ink">December</p>
                <div className="mt-2 grid grid-cols-5 gap-2">
                  {DAYS.map((x, i) => {
                    const active = dateChosen && i === 3;
                    return (
                      <div
                        key={x.n}
                        className={`relative rounded-[14px] border py-2 text-center transition-all duration-300 ${
                          active ? "border-brand bg-brand text-white shadow-lg shadow-brand/30" : "border-line text-ink"
                        }`}
                      >
                        <span className="block text-[11px] font-semibold opacity-80">{x.d}</span>
                        <span className="block text-lg font-bold leading-tight">{x.n}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {TIMES.map((t, i) => {
                    const active = timeChosen && i === 2;
                    return (
                      <div
                        key={t}
                        className={`relative rounded-[12px] py-2 text-center font-mono text-sm transition-all duration-300 ${
                          active ? "border-2 border-brand bg-tint text-brand" : "border border-edge/60 text-ink"
                        }`}
                      >
                        {active ? <Check size={13} strokeWidth={2.5} className="-mt-0.5 mr-1 inline" aria-hidden /> : null}
                        {t}
                        {active ? (
                          <MousePointer2
                            size={18}
                            className="absolute -bottom-3 right-2 animate-pop fill-ink text-white drop-shadow"
                          />
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                <p className="mt-4 flex items-center gap-1.5 text-xs text-muted">
                  <Globe size={13} /> Times shown in your time zone
                </p>
              </div>
            ) : (
              <div key="details" className="animate-fade-up space-y-3">
                <div className="rounded-[14px] bg-tint p-3 text-sm">
                  <p className="font-bold text-ink">Thu, 17 Dec · 1:00 PM</p>
                  <p className="text-muted">Signature facial · $45</p>
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold text-ink">Your name</p>
                  <div className="rounded-[10px] border border-brand px-3 py-2 text-[15px] ring-2 ring-brand/15">
                    {NAME.slice(0, typed)}
                    <span className="ml-px inline-block h-4 w-px translate-y-0.5 animate-pulse bg-ink" />
                  </div>
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold text-ink">Your skin type</p>
                  <div className="rounded-[10px] border border-line px-3 py-2 text-[15px] text-ink">Combination</div>
                </div>
                <div className="rounded-[12px] bg-brand py-2.5 text-center text-sm font-bold text-white">Confirm booking</div>
              </div>
            )
          ) : (
            <div key="booked" className="flex min-h-[260px] animate-fade-up flex-col items-center justify-center text-center">
              <span className="relative inline-flex">
                <span className="absolute inset-0 animate-ping-slow rounded-full bg-success/30" />
                <span className="relative inline-flex size-16 items-center justify-center rounded-full bg-success text-white">
                  <Check size={32} strokeWidth={3} />
                </span>
              </span>
              <p className="mt-4 text-xl font-bold text-ink">You&rsquo;re booked, Sara!</p>
              <p className="mt-1 text-sm text-muted">Thu, 17 Dec at 1:00 PM · invite sent</p>
              <div className="mt-4 flex items-center gap-2 text-xs text-muted">
                <AvatarStack names={["james", "nadia", "claire"]} size={24} />
                <span>12 more bookings this week</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* floating notifications */}
      <div className="absolute -left-4 top-24 hidden animate-float sm:block lg:-left-14">
        <div
          className={`flex items-center gap-2.5 rounded-[14px] border border-line bg-white px-3.5 py-2.5 shadow-xl transition-all duration-500 ${
            booked ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
          }`}
        >
          <span className="inline-flex size-8 items-center justify-center rounded-full bg-tint text-brand">
            <CalendarCheck size={16} />
          </span>
          <span className="text-sm">
            <span className="block font-bold text-ink">New booking</span>
            <span className="block text-xs text-muted">Sara K. · Thu 1:00 PM</span>
          </span>
        </div>
      </div>

      <div className="absolute -bottom-7 -right-3 hidden animate-float-slow sm:block lg:-right-10">
        <div
          className={`flex items-center gap-2.5 rounded-[14px] border border-line bg-white px-3.5 py-2.5 shadow-xl transition-all delay-300 duration-500 ${
            booked ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
          }`}
        >
          <span className="inline-flex size-8 items-center justify-center rounded-full bg-success/15 text-success">
            <Wallet size={16} />
          </span>
          <span className="text-sm">
            <span className="block font-bold text-ink">Deposit received</span>
            <span className="block text-xs text-muted">$10.00 · held for Sara</span>
          </span>
        </div>
      </div>

      <div className="absolute -top-5 right-6 hidden sm:block">
        <div
          className={`flex items-center gap-2.5 rounded-full bg-ink px-4 py-2 text-white shadow-xl transition-all duration-500 ${
            step === 4 ? "translate-y-0 opacity-100" : "-translate-y-3 opacity-0"
          }`}
        >
          <BellRing size={15} className="text-accent" />
          <span className="text-xs font-semibold">Reminder sent the day before</span>
        </div>
      </div>
    </div>
  );
}
