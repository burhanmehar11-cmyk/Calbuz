"use client";

import { useT } from "@/components/lang";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowUp, Sparkles } from "lucide-react";
import { msg } from "@/lib/i18n";
import { MAX_TEXT, type AssistantAnswer } from "@/lib/assistant";
import { askAssistant } from "./assistant-action";

type Message = { question: string; answer?: AssistantAnswer };

const STARTERS = [msg("What do you offer?"), msg("What's free tomorrow?"), msg("Can I change my booking later?")];

/** The business's AI assistant (Pro): answers questions and shows free times, each a link to the booking form. */
export function Assistant({ slug, business, timeZone }: { slug: string; business: string; timeZone: string }) {
  const t = useT();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<{ error: string; closed?: boolean }>();
  const [pending, start] = useTransition();
  const log = useRef<HTMLDivElement>(null);

  // Bring the newest question to the top of the box, so its answer is read from the start.
  useEffect(() => {
    const box = log.current;
    const last = box?.lastElementChild;
    if (box && last instanceof HTMLElement) box.scrollTo({ top: last.offsetTop - box.offsetTop, behavior: "smooth" });
  }, [messages]);

  const ask = (question: string) => {
    const said = question.trim();
    if (!said || pending || problem?.closed) return;
    const before = messages;
    const chat = [
      ...before.flatMap((m) => [{ from: "visitor" as const, text: m.question }, ...(m.answer ? [{ from: "assistant" as const, text: m.answer.said }] : [])]),
      { from: "visitor" as const, text: said },
    ];
    setProblem(undefined);
    setText("");
    setMessages([...before, { question: said }]);
    start(async () => {
      const reply = await askAssistant(slug, chat, Intl.DateTimeFormat().resolvedOptions().timeZone).catch(() => ({
        error: msg("We couldn't reach the assistant. Check your connection and try again."),
      }));
      if ("answer" in reply) return setMessages([...before, { question: said, answer: reply.answer }]);
      // Give the question back, so it can be sent again or changed.
      setMessages(before);
      setText(said);
      setProblem(reply);
    });
  };

  return (
    <section className="card mt-6 p-4 sm:p-5" aria-label={t("{business}'s AI assistant", { business })} data-testid="assistant">
      <h2 className="flex items-center gap-2 font-bold">
        <Sparkles size={18} className="shrink-0 text-brand" aria-hidden /> {t("Ask our AI assistant")}
      </h2>
      <p className="mt-0.5 text-sm text-muted">{t("Ask a question, or say when you’d like to come.")}</p>

      <div ref={log} role="log" aria-live="polite" className={messages.length ? "mt-4 max-h-112 space-y-5 overflow-y-auto overscroll-contain" : ""}>
        {messages.map((m, i) => (
          <div key={i} className="space-y-2.5">
            <p className="ms-auto w-fit max-w-[85%] rounded-[16px] bg-brand px-3.5 py-2 text-[15px] break-words whitespace-pre-line text-on-brand" dir="auto">{m.question}</p>
            {m.answer ? (
              <Answer answer={m.answer} slug={slug} businessZone={timeZone} />
            ) : (
              <p className="w-fit rounded-[16px] bg-tint px-3.5 py-2 text-[15px] text-muted motion-safe:animate-pulse">{t("Thinking…")}</p>
            )}
          </div>
        ))}
      </div>

      {messages.length === 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {STARTERS.map((s) => t(s)).map((s) => (
            <button key={s} type="button" className="rounded-full border border-line px-3 py-1.5 text-sm font-semibold hover:border-brand hover:text-brand" onClick={() => ask(s)}>
              {s}
            </button>
          ))}
        </div>
      ) : null}
      {problem ? <p role="alert" className="mt-3 text-sm font-medium text-alert">{t.known(problem.error)}</p> : null}

      <form
        className="mt-3 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <textarea
          className="field max-h-32 min-h-11 flex-1 resize-none field-sizing-content"
          rows={1}
          aria-label={t("Your question")}
          placeholder={t("Type your question")}
          value={text}
          maxLength={MAX_TEXT}
          disabled={problem?.closed}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            ask(text);
          }}
        />
        <button type="submit" className="btn-primary size-11 shrink-0 p-0!" aria-label={t("Send")} disabled={pending || !text.trim() || problem?.closed}>
          <ArrowUp size={18} aria-hidden />
        </button>
      </form>
      <p className="mt-2 text-xs text-muted">{t("Answers come from AI and can be wrong. Please don’t share private details here.")}</p>
    </section>
  );
}

function Answer({ answer, slug, businessZone }: { answer: AssistantAnswer; slug: string; businessZone: string }) {
  const t = useT();
  const { times, service } = answer;
  const hour12 = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12 ?? t.hour12;
  return (
    <div className="space-y-3">
      <p className="w-fit max-w-[92%] rounded-[16px] bg-tint px-3.5 py-2 text-[15px] break-words whitespace-pre-line" dir="auto">{answer.reply}</p>
      {times ? (
        <div className="space-y-3" data-testid="assistant-times">
          {times.later ? <p className="text-sm font-semibold">{t("Next free times")}</p> : null}
          {times.days.map((d) => (
            <div key={d.date}>
              <p className="mb-1.5 text-sm font-semibold text-muted">{t.dateKey(d.date)}</p>
              <ul className="flex flex-wrap gap-2">
                {d.starts.map((s) => (
                  <li key={s}>
                    <Link
                      href={`/${slug}/${times.slug}?start=${encodeURIComponent(s)}${times.staff ? `&staff=${times.staff}` : ""}`}
                      prefetch={false}
                      className="btn-secondary btn-sm"
                    >
                      {t.time(new Date(s), times.zone, hour12)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="text-sm text-muted">
            {times.zone === businessZone ? null : <>{t("Shown in your time zone.")} </>}
            <Link href={`/${slug}/${times.slug}`} prefetch={false} className="font-semibold text-brand">{t("See all times for {name}", { name: times.name })}</Link>
          </p>
        </div>
      ) : service ? (
        <Link href={`/${slug}/${service.slug}`} prefetch={false} className="btn-secondary btn-sm w-fit">{t("Book {name}", { name: service.name })}</Link>
      ) : null}
    </div>
  );
}
