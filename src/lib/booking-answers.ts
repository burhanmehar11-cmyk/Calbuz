import type { BookingQuestion } from "@/db/schema";
import { formatPhone, normalizePhone } from "./phone";
import { isDateKey } from "./time";

/** Checks what a client answered to a service's own questions (custom fields). */

type Form = Pick<FormData, "get" | "getAll">;
type Checked = { value: string } | { error: string };

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** "9 Feb 2027": day first with the month's name, so nobody reads it as September. */
const day = (key: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}T00:00:00Z`));

/** "example.com/work" or a full address, as a tidy http(s) link; null when it isn't one. */
export function cleanLink(raw: string): string | null {
  const value = raw.trim();
  if (!value || value.length > 500 || /\s/.test(value)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^[^/:]+\.[^/:]+:\d/.test(value) ? value : `https://${value}`);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || !/[^.]\.[^.]/.test(url.hostname)) return null;
    return url.pathname === "/" && !url.search && !url.hash ? url.origin : url.href;
  } catch {
    return null;
  }
}

function check(q: BookingQuestion, raw: string, country: string): Checked {
  switch (q.type) {
    case "select":
      return q.options?.includes(raw) ? { value: raw } : { error: `Please choose an answer for: ${q.label}` };
    case "number": {
      const value = raw.replace(/^\+/, "").replace(/^(-?)(?=\.)/, (sign) => `${sign}0`);
      return /^-?\d{1,15}(\.\d{1,6})?$/.test(value) ? { value } : { error: `Please enter a number for: ${q.label}` };
    }
    case "date":
      return isDateKey(raw) ? { value: day(raw) } : { error: `Please choose a date for: ${q.label}` };
    case "phone": {
      const phone = normalizePhone(raw, country, { landline: true });
      return phone ? { value: formatPhone(phone) } : { error: `Please enter a valid phone number for: ${q.label}` };
    }
    case "url": {
      const link = cleanLink(raw);
      return link ? { value: link } : { error: `Please enter a web address, like example.com, for: ${q.label}` };
    }
    default:
      return { value: raw.slice(0, q.type === "textarea" ? 1000 : 300) };
  }
}

/** The answer to one question, null when it was left empty, or what to tell the client. */
function answerTo(q: BookingQuestion, fd: Form, country: string): Checked | null {
  const name = `q_${q.id}`;
  if (q.type === "checkbox") {
    const ticked = fd.get(name) === "on";
    return q.required && !ticked ? { error: `Please tick: ${q.label}` } : { value: ticked ? "Yes" : "No" };
  }
  if (q.type === "multiselect") {
    const picked = new Set(fd.getAll(name).map(text).filter(Boolean));
    const options = q.options ?? [];
    if ([...picked].some((p) => !options.includes(p))) return { error: `Please choose from the list for: ${q.label}` };
    // In the business's order, whatever order the browser sent them in.
    return picked.size ? { value: options.filter((o) => picked.has(o)).join(", ") } : null;
  }
  const raw = text(fd.get(name));
  return raw ? check(q, raw, country) : null;
}

/** Keeps both answers when two questions have the same label. */
export function addAnswer(answers: Record<string, string>, label: string, value: string) {
  let key = label;
  for (let n = 2; Object.hasOwn(answers, key); n++) key = `${label} (${n})`;
  answers[key] = value;
}

/** Every answer by its question's label, or the first problem to show the client. */
export function readAnswers(questions: BookingQuestion[], fd: Form, country: string): { answers: Record<string, string> } | { error: string } {
  const answers: Record<string, string> = {};
  for (const q of questions) {
    const answer = answerTo(q, fd, country);
    if (answer && "error" in answer) return answer;
    if (answer) addAnswer(answers, q.label, answer.value);
    else if (q.required) return { error: `Please answer: ${q.label}` };
  }
  return { answers };
}
