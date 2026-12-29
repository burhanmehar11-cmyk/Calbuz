"use client";

import { useT } from "@/components/lang";
import { useCallback, useEffect, useRef, useState } from "react";
import { BellRing, Clock, Ticket, Users } from "lucide-react";
import { formatCountdown } from "@/lib/queue";
import type { PatientQueueState } from "@/server/queue";

const POLL_MS = 3_000;

/**
 * The patient's live queue: polls the line every few seconds (and when the
 * phone comes back to the page) and counts the estimate down every second.
 * Times come from the server clock, so a phone set wrong still counts right.
 */
export function LiveQueue({ token, initial, dateLabel }: { token: string; initial: PatientQueueState; dateLabel: string | null }) {
  const t = useT();
  const [state, setState] = useState(initial);
  // Server clock minus phone clock, set once mounted and on every poll.
  const offset = useRef(0);
  const [now, setNow] = useState(() => new Date(initial.serverNow).getTime());

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/queue/${encodeURIComponent(token)}`, { cache: "no-store" });
      if (!res.ok) return;
      const next = (await res.json()) as PatientQueueState;
      offset.current = new Date(next.serverNow).getTime() - Date.now();
      setState(next);
    } catch {
      // Offline for a moment: keep counting down from what we have.
    }
  }, [token]);

  const done = state.status === "completed" || state.status === "no_show" || state.phase === "cancelled";

  useEffect(() => {
    if (done || state.phase === "none") return;
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    const onShow = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, [load, done, state.phase]);

  useEffect(() => {
    offset.current = new Date(initial.serverNow).getTime() - Date.now();
    const tick = setInterval(() => setNow(Date.now() + offset.current), 1_000);
    return () => clearInterval(tick);
  }, [initial.serverNow]);

  if (state.phase === "none" || state.phase === "cancelled") return null;

  if (state.phase === "pending") {
    return (
      <section className="card mt-6 p-5 text-center" aria-label={t("Clinic queue")}>
        <p className="font-semibold">{t("You’ll get a queue ticket once your visit is confirmed.")}</p>
      </section>
    );
  }

  if (state.phase === "upcoming") {
    return (
      <section className="card mt-6 p-5 text-center" aria-label={t("Clinic queue")}>
        <p className="text-sm text-muted">{t("Your ticket")}</p>
        <p className="mt-1 text-4xl font-bold tabular-nums text-brand">#{state.ticket}</p>
        <p className="mt-2 text-sm text-muted">
          {dateLabel ? t("The live queue opens on the day ({date}). Open this page then to see your wait.", { date: dateLabel }) : t("The live queue opens on the day. Open this page then to see your wait.")}
        </p>
      </section>
    );
  }

  // A held estimate moves with the clock, so it's shown as of the last update
  // instead of counting down and jumping back up on every poll.
  const held = state.estimateHold !== null && state.estimateHold !== undefined;
  const remaining = state.estimatedStart
    ? new Date(state.estimatedStart).getTime() - (held ? new Date(state.serverNow).getTime() : now)
    : 0;
  const waitLabel = !held ? formatCountdown(remaining) : remaining < 60_000 ? t("Any moment") : t("{n} min", { n: Math.ceil(remaining / 60_000) });
  const called = state.status === "called";
  const next = state.status === "waiting" && state.ahead === 0;

  let headline: string;
  if (called) headline = t("It’s your turn");
  else if (state.status === "completed") headline = t("Your visit is complete");
  else if (state.status === "no_show") headline = t("Your turn was missed");
  else if (next) headline = t("You’re next");
  else headline = t("Live queue");

  return (
    <section
      className={`mt-6 overflow-hidden rounded-[12px] border ${called ? "border-brand bg-brand text-on-brand" : "border-line bg-surface"}`}
      aria-label={t("Clinic queue")}
    >
      <div className="px-5 pt-5 text-center">
        <h2 className={`text-2xl font-bold ${called ? "" : next ? "text-brand" : ""}`} aria-live="polite" data-testid="queue-headline">
          {called ? <BellRing className="me-2 inline align-[-4px]" size={24} aria-hidden /> : null}
          {headline}
        </h2>
        {called ? <p className="mt-1">{t("Please go to the doctor’s room now.")}</p> : null}
        {state.status === "completed" ? <p className="mt-1 text-sm text-muted">{t("Thank you for visiting.")}</p> : null}
        {state.status === "no_show" ? <p className="mt-1 text-sm text-muted">{t("Please speak to the front desk.")}</p> : null}
      </div>

      <dl className="grid grid-cols-2 gap-px p-5" data-testid="live-queue">
        <Figure icon={<Ticket size={16} aria-hidden />} label={t("Now serving")} value={state.nowServing ? `#${state.nowServing}` : "—"} called={called} testId="now-serving" />
        <Figure icon={<Ticket size={16} aria-hidden />} label={t("Your ticket")} value={`#${state.ticket}`} called={called} strong testId="your-ticket" />
        {state.status === "waiting" ? (
          <>
            <Figure
              icon={<Users size={16} aria-hidden />}
              label={t("Ahead of you")}
              value={t.n(state.ahead, "{n} person", "{n} people")}
              called={called}
              testId="ahead"
            />
            <Figure
              icon={<Clock size={16} aria-hidden />}
              label={t("Estimated wait")}
              value={waitLabel}
              called={called}
              strong
              testId="wait"
            />
          </>
        ) : null}
      </dl>

      {state.status === "waiting" && held && !next ? (
        <p className="border-t border-line px-5 py-3 text-center text-sm" data-testid="hold">
          {state.estimateHold === "overrun"
            ? t("The current visit is taking longer than planned. Your wait will count down again when it ends.")
            : t("Waiting for the doctor to call the next patient. Your wait will count down once they do.")}
        </p>
      ) : null}
      {state.status === "waiting" && state.delayMinutes > 0 ? (
        <p className="border-t border-line px-5 py-3 text-center text-sm" data-testid="delay">
          {t("The doctor is running about {n} min late. Your wait includes this.", { n: state.delayMinutes })}
        </p>
      ) : null}
      {state.status === "waiting" ? (
        <p className="border-t border-line px-5 py-3 text-center text-xs text-muted">{t("Updates live. An estimate, not a fixed time.")}</p>
      ) : null}
    </section>
  );
}

function Figure({
  icon,
  label,
  value,
  called,
  strong,
  testId,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  called: boolean;
  strong?: boolean;
  testId: string;
}) {
  return (
    <div className={`rounded-[10px] p-3 text-center ${called ? "bg-white/10" : "bg-canvas"}`}>
      <dt className={`flex items-center justify-center gap-1 text-xs ${called ? "" : "text-muted"}`}>
        {icon}
        {label}
      </dt>
      <dd className={`mt-1 tabular-nums ${strong ? "text-3xl font-bold" : "text-2xl font-semibold"}`} data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}
