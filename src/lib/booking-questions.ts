import type { BookingQuestion } from "@/db/schema";

/**
 * The extra questions (custom fields) a service asks when someone books.
 * The editor, the booking form and the AI writer share this; answers are checked in booking-answers.ts.
 */

export type QuestionType = BookingQuestion["type"];

export const MAX_QUESTIONS = 10;
export const MAX_LABEL = 200;
export const MAX_OPTIONS = 20;
const MAX_OPTION = 80;

export const QUESTION_TYPES: { id: QuestionType; label: string; example: string }[] = [
  { id: "text", label: "Short answer", example: "e.g. Any allergies we should know about?" },
  { id: "textarea", label: "Paragraph", example: "e.g. What would you like to work on?" },
  { id: "select", label: "Choose one", example: "e.g. How did you hear about us?" },
  { id: "multiselect", label: "Choose several", example: "e.g. Which areas should we focus on?" },
  { id: "checkbox", label: "Tick box", example: "e.g. I agree to arrive 10 minutes early" },
  { id: "number", label: "Number", example: "e.g. How many people are coming?" },
  { id: "date", label: "Date", example: "e.g. When is your event?" },
  { id: "phone", label: "Phone number", example: "e.g. Emergency contact number" },
  { id: "url", label: "Web link", example: "e.g. Link to your website" },
];

const IDS = new Set<string>(QUESTION_TYPES.map((t) => t.id));

/** Questions answered by picking from a list the business wrote. */
export const hasOptions = (type: QuestionType) => type === "select" || type === "multiselect";

export const newQuestionId = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0");

const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");

/** Choices without blanks or repeats. A comma separates choices in the editor and in saved answers, so none keeps one. */
export function cleanOptions(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [];
  return [...new Set(list.map((o) => line(typeof o === "string" ? o.replaceAll(",", " ") : "", MAX_OPTION)).filter(Boolean))].slice(0, MAX_OPTIONS);
}

/**
 * Checks questions from the editor. Blank ones are dropped.
 * Returns the questions to save, or what to tell the owner.
 */
export function cleanQuestions(raw: unknown): BookingQuestion[] | string {
  const wrong = "Please check the booking questions.";
  if (!Array.isArray(raw) || raw.length > MAX_QUESTIONS) return wrong;
  const out: BookingQuestion[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const q = (item ?? {}) as Partial<Record<keyof BookingQuestion, unknown>>;
    if (typeof q.id !== "string" || !/^[a-z0-9]{4,16}$/.test(q.id) || seen.has(q.id)) return wrong;
    if (typeof q.type !== "string" || !IDS.has(q.type)) return wrong;
    const label = line(q.label, MAX_LABEL);
    if (!label) continue;
    seen.add(q.id);
    const question: BookingQuestion = { id: q.id, label, type: q.type as QuestionType, required: q.required === true };
    if (hasOptions(question.type)) {
      question.options = cleanOptions(q.options);
      if (question.options.length < 2) return `Give "${label}" at least two choices.`;
    }
    out.push(question);
  }
  return out;
}
