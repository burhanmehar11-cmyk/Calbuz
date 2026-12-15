"use client";

import { startTransition, useActionState, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { FormStatus } from "@/components/form-status";
import type { RoutingDestination, RoutingQuestion, RoutingQuestionType, RoutingRule, RoutingSpec } from "@/lib/routing";
import { saveRoutingForm } from "../actions";

type Option = { id: string; name: string };
type Props = {
  id: string;
  title: string;
  slug: string;
  intro: string;
  active: boolean;
  spec: RoutingSpec;
  services: Option[];
  staff: Option[];
  linkBase: string;
};

const TYPES: { id: RoutingQuestionType; name: string }[] = [
  { id: "choice", name: "Multiple choice" },
  { id: "text", name: "Short answer" },
  { id: "name", name: "Name" },
  { id: "email", name: "Email" },
];

const newId = () => `q${Math.random().toString(36).slice(2, 8)}`;

function Destination({
  value,
  onChange,
  services,
  staff,
  label,
}: {
  value: RoutingDestination;
  onChange: (d: RoutingDestination) => void;
  services: Option[];
  staff: Option[];
  label: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label={`${label}: send to`}
        className="field w-auto py-2 text-sm"
        value={value.kind}
        onChange={(e) => {
          const k = e.target.value as RoutingDestination["kind"];
          onChange(
            k === "service"
              ? { kind: "service", serviceId: services[0]?.id ?? "", staffId: null }
              : k === "url"
                ? { kind: "url", url: "https://" }
                : { kind: "message", text: "" },
          );
        }}
      >
        <option value="service">Book a service</option>
        <option value="url">Go to a website</option>
        <option value="message">Show a message</option>
      </select>
      {value.kind === "service" ? (
        <>
          <select
            aria-label={`${label}: service`}
            className="field w-auto py-2 text-sm"
            value={value.serviceId}
            onChange={(e) => onChange({ ...value, serviceId: e.target.value })}
          >
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {staff.length > 1 ? (
            <select
              aria-label={`${label}: with`}
              className="field w-auto py-2 text-sm"
              value={value.staffId ?? ""}
              onChange={(e) => onChange({ ...value, staffId: e.target.value || null })}
            >
              <option value="">with anyone available</option>
              {staff.map((p) => (
                <option key={p.id} value={p.id}>
                  with {p.name}
                </option>
              ))}
            </select>
          ) : null}
        </>
      ) : value.kind === "url" ? (
        <input
          aria-label={`${label}: website address`}
          className="field min-w-60 flex-1 py-2 text-sm"
          type="url"
          value={value.url}
          onChange={(e) => onChange({ kind: "url", url: e.target.value })}
          placeholder="https://example.com/pricing"
        />
      ) : (
        <textarea
          aria-label={`${label}: message`}
          className="field min-h-16 flex-1 py-2 text-sm"
          value={value.text}
          maxLength={500}
          onChange={(e) => onChange({ kind: "message", text: e.target.value })}
          placeholder="Thanks! We'll email you within a day."
        />
      )}
    </div>
  );
}

export function RoutingEditor(props: Props) {
  const [questions, setQuestions] = useState<RoutingQuestion[]>(props.spec.questions);
  const [rules, setRules] = useState<RoutingRule[]>(props.spec.rules);
  const [fallback, setFallback] = useState<RoutingDestination>(props.spec.fallback);
  const [slug, setSlug] = useState(props.slug);
  const [state, action, pending] = useActionState(saveRoutingForm.bind(null, props.id), undefined);

  const setQ = (i: number, patch: Partial<RoutingQuestion>) =>
    setQuestions((qs) => qs.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const moveQ = (i: number, by: number) =>
    setQuestions((qs) => {
      const next = [...qs];
      const [q] = next.splice(i, 1);
      next.splice(i + by, 0, q);
      return next;
    });
  const setR = (i: number, patch: Partial<RoutingRule>) => setRules((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const checkable = questions.filter((q) => q.label.trim());

  return (
    <form
      // Submitted by hand: React's automatic reset after a form action would put
      // these controlled fields back to their first option on screen.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }} className="space-y-5" data-testid="routing-editor">
      <input type="hidden" name="spec" value={JSON.stringify({ questions, rules, fallback })} />
      <section className="card space-y-4 p-5">
        <label className="label block">
          Title
          <input className="field mt-1.5" name="title" defaultValue={props.title} maxLength={120} required />
        </label>
        <label className="label block">
          Intro <span className="font-normal text-muted">(optional)</span>
          <textarea className="field mt-1.5 min-h-20" name="intro" defaultValue={props.intro} maxLength={600} />
        </label>
        <div className="flex flex-wrap items-end gap-4">
          <label className="label block">
            Link
            <span className="mt-1.5 flex items-center gap-1 text-sm font-normal text-muted">
              {props.linkBase}
              <input
                className="field w-48 py-2 text-sm"
                name="slug"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                maxLength={48}
                aria-label="Link name"
              />
            </span>
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm font-semibold">
            <input type="checkbox" name="active" defaultChecked={props.active} className="size-4 accent-[var(--color-brand)]" />
            Accepting answers
          </label>
        </div>
      </section>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-bold">Questions</h2>
          <p className="text-sm text-muted">Name and email answers fill in the booking form for them.</p>
        </div>
        <ol className="space-y-3">
          {questions.map((q, i) => (
            <li key={q.id} className="rounded-[12px] border border-line p-3.5" data-testid="routing-question">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  aria-label={`Question ${i + 1}`}
                  className="field min-w-48 flex-1 py-2 text-sm"
                  value={q.label}
                  maxLength={200}
                  onChange={(e) => setQ(i, { label: e.target.value })}
                  placeholder="What would you like to talk about?"
                />
                <select
                  aria-label={`Question ${i + 1} type`}
                  className="field w-auto py-2 text-sm"
                  value={q.type}
                  onChange={(e) => {
                    const type = e.target.value as RoutingQuestionType;
                    setQ(i, { type, options: type === "choice" ? (q.options.length ? q.options : ["", ""]) : [] });
                  }}
                >
                  {TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn-ghost btn-sm px-2" aria-label="Move up" disabled={i === 0} onClick={() => moveQ(i, -1)}>
                  <ArrowUp size={15} />
                </button>
                <button type="button" className="btn-ghost btn-sm px-2" aria-label="Move down" disabled={i === questions.length - 1} onClick={() => moveQ(i, 1)}>
                  <ArrowDown size={15} />
                </button>
                <button
                  type="button"
                  className="btn-ghost btn-sm px-2 text-alert"
                  aria-label={`Remove question ${i + 1}`}
                  onClick={() => {
                    setQuestions((qs) => qs.filter((_, j) => j !== i));
                    setRules((rs) => rs.filter((r) => r.questionId !== q.id));
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
              {q.type === "choice" ? (
                <label className="mt-2.5 block text-sm font-semibold">
                  Options, one per line
                  <textarea
                    aria-label={`Question ${i + 1} options`}
                    className="field mt-1 min-h-20 py-2 text-sm"
                    value={q.options.join("\n")}
                    onChange={(e) => setQ(i, { options: e.target.value.split("\n") })}
                  />
                </label>
              ) : null}
              {q.type === "choice" || q.type === "text" ? (
                <label className="mt-2 flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={q.required}
                    onChange={(e) => setQ(i, { required: e.target.checked })}
                    className="size-4 accent-[var(--color-brand)]"
                  />
                  Required
                </label>
              ) : null}
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => setQuestions((qs) => [...qs, { id: newId(), label: "", type: "choice", options: ["", ""], required: true }])}
        >
          <Plus size={15} /> Add question
        </button>
      </section>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-bold">Routes</h2>
          <p className="text-sm text-muted">Checked from the top. The first one that matches decides where they go.</p>
        </div>
        <ol className="space-y-3">
          {rules.map((r, i) => {
            const q = questions.find((x) => x.id === r.questionId);
            const choices = q?.type === "choice" && r.op === "is" ? q.options.map((o) => o.trim()).filter(Boolean) : null;
            return (
              <li key={i} className="space-y-2.5 rounded-[12px] border border-line p-3.5" data-testid="routing-rule">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-bold">If</span>
                  <select
                    aria-label={`Route ${i + 1} question`}
                    className="field w-auto max-w-64 py-2 text-sm"
                    value={r.questionId}
                    onChange={(e) => setR(i, { questionId: e.target.value, value: "" })}
                  >
                    {checkable.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={`Route ${i + 1} match`}
                    className="field w-auto py-2 text-sm"
                    value={r.op}
                    onChange={(e) => setR(i, { op: e.target.value as RoutingRule["op"] })}
                  >
                    <option value="is">is</option>
                    <option value="contains">contains</option>
                  </select>
                  {choices ? (
                    <select
                      aria-label={`Route ${i + 1} answer`}
                      className="field w-auto max-w-64 py-2 text-sm"
                      value={r.value}
                      onChange={(e) => setR(i, { value: e.target.value })}
                    >
                      <option value="">Choose…</option>
                      {choices.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      aria-label={`Route ${i + 1} answer`}
                      className="field w-48 py-2 text-sm"
                      value={r.value}
                      maxLength={120}
                      onChange={(e) => setR(i, { value: e.target.value })}
                    />
                  )}
                  <button
                    type="button"
                    className="btn-ghost btn-sm ml-auto px-2 text-alert"
                    aria-label={`Remove route ${i + 1}`}
                    onClick={() => setRules((rs) => rs.filter((_, j) => j !== i))}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <Destination label={`Route ${i + 1}`} value={r.to} onChange={(to) => setR(i, { to })} services={props.services} staff={props.staff} />
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          className="btn-secondary btn-sm"
          disabled={checkable.length === 0}
          onClick={() =>
            setRules((rs) => [
              ...rs,
              { questionId: checkable[0].id, op: "is", value: "", to: { kind: "service", serviceId: props.services[0]?.id ?? "", staffId: null } },
            ])
          }
        >
          <Plus size={15} /> Add route
        </button>
        <div className="space-y-2 rounded-[12px] bg-canvas p-3.5">
          <p className="text-sm font-bold">Otherwise</p>
          <Destination label="Otherwise" value={fallback} onChange={setFallback} services={props.services} staff={props.staff} />
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save form"}
        </button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
