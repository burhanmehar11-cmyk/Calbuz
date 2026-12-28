import { describe, expect, it } from "vitest";
import type { BookingQuestion } from "@/db/schema";
import { cleanLink, readAnswers } from "./booking-answers";
import { cleanOptions, cleanQuestions, newQuestionId, QUESTION_TYPES } from "./booking-questions";

const q = (over: Partial<BookingQuestion>): BookingQuestion => ({ id: "abcd", label: "Question", type: "text", required: false, ...over });
const form = (values: Record<string, string | string[]>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) for (const x of [v].flat()) fd.append(k, x);
  return fd;
};
const answer = (over: Partial<BookingQuestion>, value?: string | string[], country = "US") => {
  const r = readAnswers([q(over)], form(value === undefined ? {} : { q_abcd: value }), country);
  return "error" in r ? r.error : r.answers.Question;
};

describe("cleanQuestions", () => {
  it("keeps every type and drops blank questions", () => {
    const all = QUESTION_TYPES.map((t, i) => ({ id: `quest${i}`, label: ` ${t.label}  here `, type: t.id, options: ["A", "B"], required: true }));
    const saved = cleanQuestions([...all, { id: "blank1", label: "  ", type: "text", required: false }]);
    expect(saved).toHaveLength(QUESTION_TYPES.length);
    expect((saved as BookingQuestion[])[0]).toEqual({ id: "quest0", label: "Short answer here", type: "text", required: true });
    expect((saved as BookingQuestion[]).filter((x) => x.options).map((x) => x.type)).toEqual(["select", "multiselect"]);
  });
  it("explains what is wrong", () => {
    expect(cleanQuestions([q({ type: "multiselect", label: "Areas", options: ["Back", "Back", ""] })])).toContain('Give "Areas" at least two choices');
    for (const bad of [null, "x", [{ ...q({}), type: "file" }], [{ ...q({}), id: "../x" }], [q({}), q({})], Array(11).fill(q({}))]) expect(cleanQuestions(bad)).toBe("Please check the booking questions.");
  });
  it("keeps commas out of choices, because they separate saved answers", () => {
    expect(cleanOptions(["Neck, back", " Neck,", 5, ""])).toEqual(["Neck back", "Neck"]);
  });
  it("makes ids the check accepts", () => {
    for (let i = 0; i < 200; i++) expect(newQuestionId()).toMatch(/^[a-z0-9]{8}$/);
  });
});

describe("readAnswers", () => {
  it("skips empty optional answers and asks for required ones", () => {
    expect(answer({})).toBeUndefined();
    expect(answer({ required: true }, "  ")).toBe("Please answer: Question");
    expect(answer({ required: true, type: "multiselect", options: ["A", "B"] })).toBe("Please answer: Question");
  });
  it("trims long text", () => {
    expect(answer({}, "x".repeat(400))).toHaveLength(300);
    expect(answer({ type: "textarea" }, "x".repeat(1400))).toHaveLength(1000);
  });
  it("only takes choices from the list, in the business's order", () => {
    expect(answer({ type: "select", options: ["A", "B"] }, "B")).toBe("B");
    expect(answer({ type: "select", options: ["A", "B"] }, "C")).toContain("choose");
    expect(answer({ type: "multiselect", options: ["Neck", "Back", "Legs"] }, ["Legs", "Neck", "Legs"])).toBe("Neck, Legs");
    expect(answer({ type: "multiselect", options: ["Neck", "Back"] }, ["Neck", "Arm"])).toContain("from the list");
  });
  it("records tick boxes either way, and insists on required ones", () => {
    expect(answer({ type: "checkbox" }, "on")).toBe("Yes");
    expect(answer({ type: "checkbox" })).toBe("No");
    expect(answer({ type: "checkbox", required: true })).toBe("Please tick: Question");
  });
  it("checks numbers and dates", () => {
    expect(answer({ type: "number" }, "12")).toBe("12");
    expect(answer({ type: "number" }, "-.5")).toBe("-0.5");
    for (const bad of ["12a", "1e9", "1,5", "--1", "9".repeat(16)]) expect(answer({ type: "number" }, bad)).toContain("a number");
    expect(answer({ type: "date" }, "2027-02-09")).toBe("9 Feb 2027");
    for (const bad of ["2027-02-30", "09/02/2027"]) expect(answer({ type: "date" }, bad)).toContain("choose a date");
  });
  it("reads phone numbers in the business's country, landlines too", () => {
    expect(answer({ type: "phone" }, "020 7946 0958", "GB")).toBe("+44 20 7946 0958");
    expect(answer({ type: "phone" }, "+1 415 555 2671", "GB")).toBe("+1 415 555 2671");
    expect(answer({ type: "phone" }, "12", "GB")).toContain("valid phone number");
  });
  it("accepts web addresses with or without https", () => {
    expect(cleanLink("example.com")).toBe("https://example.com");
    expect(cleanLink("example.com:8080/a")).toBe("https://example.com:8080/a");
    expect(cleanLink("http://example.com/work?x=1")).toBe("http://example.com/work?x=1");
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "example", "https://a:b@example.com", "two words.com", "mailto:a@b.co", "https://.com", "ftp://example.com"]) expect(cleanLink(bad), bad).toBeNull();
    expect(answer({ type: "url" }, "not a link")).toContain("web address");
  });
  it("keeps both answers when labels repeat", () => {
    const r = readAnswers([q({ id: "aaaa" }), q({ id: "bbbb" })], form({ q_aaaa: "one", q_bbbb: "two" }), "US");
    expect(r).toEqual({ answers: { Question: "one", "Question (2)": "two" } });
  });
});
