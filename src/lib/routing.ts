/**
 * Routing forms: a few questions first, then the answers pick where the visitor
 * goes: a service (optionally with one person), another website, or a message.
 * Rules are checked in order; the first match wins, else the fallback.
 */

export type RoutingQuestionType = "choice" | "text" | "name" | "email";
export type RoutingQuestion = { id: string; label: string; type: RoutingQuestionType; options: string[]; required: boolean };
export type RoutingDestination =
  | { kind: "service"; serviceId: string; staffId: string | null }
  | { kind: "url"; url: string }
  | { kind: "message"; text: string };
export type RoutingRule = { questionId: string; op: "is" | "contains"; value: string; to: RoutingDestination };
export type RoutingSpec = { questions: RoutingQuestion[]; rules: RoutingRule[]; fallback: RoutingDestination };
export type Answers = Record<string, string>;

export const MAX_QUESTIONS = 10;
export const MAX_RULES = 25;
const MAX_OPTIONS = 20;

const clean = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** An https address on a public host, or null. */
export function safeUrl(raw: unknown) {
  try {
    const u = new URL(String(raw ?? "").trim());
    if (u.protocol !== "https:" || !u.hostname.includes(".") || u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
}

type Known = { serviceIds: Set<string>; staffIds: Set<string> };

function cleanDestination(raw: unknown, known: Known): RoutingDestination | string {
  const d = (raw ?? {}) as Record<string, unknown>;
  if (d.kind === "service") {
    const serviceId = String(d.serviceId ?? "");
    if (!known.serviceIds.has(serviceId)) return "Choose a service for every route.";
    const staffId = d.staffId ? String(d.staffId) : null;
    if (staffId && !known.staffIds.has(staffId)) return "Choose someone on your team, or anyone.";
    return { kind: "service", serviceId, staffId };
  }
  if (d.kind === "url") {
    const url = safeUrl(d.url);
    return url ? { kind: "url", url } : "Website routes need a full https:// address.";
  }
  if (d.kind === "message") {
    const text = clean(d.text, 500);
    return text ? { kind: "message", text } : "Write the message to show.";
  }
  return "Choose where each route goes.";
}

/** Checks a form spec from the editor. Returns the cleaned spec or the first problem. */
export function cleanSpec(raw: unknown, known: Known): { spec: RoutingSpec } | { error: string } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const qs = Array.isArray(r.questions) ? r.questions : [];
  if (qs.length === 0) return { error: "Add at least one question." };
  if (qs.length > MAX_QUESTIONS) return { error: `Use at most ${MAX_QUESTIONS} questions.` };
  const questions: RoutingQuestion[] = [];
  const seenIds = new Set<string>();
  for (const q of qs as Record<string, unknown>[]) {
    const id = clean(q.id, 40);
    const label = clean(q.label, 200);
    const type = ["choice", "text", "name", "email"].includes(String(q.type)) ? (q.type as RoutingQuestionType) : null;
    if (!id || !/^[a-z0-9_-]+$/i.test(id) || seenIds.has(id)) return { error: "Each question needs its own id." };
    if (!label) return { error: "Every question needs a label." };
    if (!type) return { error: `Choose a type for “${label}”.` };
    seenIds.add(id);
    const options =
      type === "choice"
        ? [...new Set((Array.isArray(q.options) ? q.options : []).map((o) => clean(o, 120)).filter(Boolean))].slice(0, MAX_OPTIONS)
        : [];
    if (type === "choice" && options.length < 2) return { error: `Give “${label}” at least two options.` };
    questions.push({ id, label, type, options, required: type === "email" || type === "name" || !!q.required });
  }
  if (questions.filter((q) => q.type === "email").length > 1 || questions.filter((q) => q.type === "name").length > 1)
    return { error: "Use one name and one email question at most." };

  const rs = Array.isArray(r.rules) ? r.rules : [];
  if (rs.length > MAX_RULES) return { error: `Use at most ${MAX_RULES} routes.` };
  const rules: RoutingRule[] = [];
  for (const x of rs as Record<string, unknown>[]) {
    const q = questions.find((q) => q.id === x.questionId);
    if (!q) return { error: "Every route needs a question to check." };
    const op = x.op === "contains" ? "contains" : "is";
    const value = clean(x.value, 120);
    if (!value) return { error: `Give the answer to match for “${q.label}”.` };
    if (q.type === "choice" && op === "is" && !q.options.includes(value)) return { error: `“${value}” isn't an option of “${q.label}”.` };
    const to = cleanDestination(x.to, known);
    if (typeof to === "string") return { error: to };
    rules.push({ questionId: q.id, op, value, to });
  }
  const fallback = cleanDestination(r.fallback, known);
  if (typeof fallback === "string") return { error: `Otherwise: ${fallback.charAt(0).toLowerCase()}${fallback.slice(1)}` };
  return { spec: { questions, rules, fallback } };
}

/** Checks a visitor's answers. */
export function cleanAnswers(questions: RoutingQuestion[], fd: { get(k: string): unknown }): { answers: Answers } | { error: string } {
  const answers: Answers = {};
  for (const q of questions) {
    const v = clean(fd.get(`q_${q.id}`), q.type === "text" ? 500 : 200);
    if (!v) {
      if (q.required) return { error: `Please answer “${q.label}”.` };
      continue;
    }
    if (q.type === "choice" && !q.options.includes(v)) return { error: `Pick an option for “${q.label}”.` };
    if (q.type === "email" && !EMAIL.test(v)) return { error: "Enter a valid email address." };
    answers[q.id] = v;
  }
  return { answers };
}

const fold = (s: string) => s.toLocaleLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");

/** Where these answers go: the first matching route, else the fallback. */
export function route(spec: Pick<RoutingSpec, "rules" | "fallback">, answers: Answers): { to: RoutingDestination; rule: number | null } {
  for (const [i, r] of spec.rules.entries()) {
    const a = answers[r.questionId];
    if (a === undefined) continue;
    if (r.op === "is" ? fold(a) === fold(r.value) : fold(a).includes(fold(r.value))) return { to: r.to, rule: i };
  }
  return { to: spec.fallback, rule: null };
}
