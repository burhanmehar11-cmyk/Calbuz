import { describe, expect, it } from "vitest";
import { cleanAnswers, cleanSpec, route, safeUrl } from "./routing";

const known = { serviceIds: new Set(["s1", "s2"]), staffIds: new Set(["p1"]) };
const base = {
  questions: [
    { id: "name", label: "Your name", type: "name" },
    { id: "size", label: "Company size", type: "choice", options: ["1-10", "11-200", "200+", "1-10"] },
    { id: "need", label: "What do you need?", type: "text" },
  ],
  rules: [
    { questionId: "size", op: "is", value: "200+", to: { kind: "service", serviceId: "s2", staffId: "p1" } },
    { questionId: "need", op: "contains", value: "café", to: { kind: "url", url: "https://example.com/cafes" } },
  ],
  fallback: { kind: "service", serviceId: "s1" },
};

describe("cleanSpec", () => {
  it("accepts a good form and tidies it", () => {
    const r = cleanSpec(base, known);
    if (!("spec" in r)) throw new Error(r.error);
    expect(r.spec.questions[1].options).toEqual(["1-10", "11-200", "200+"]);
    expect(r.spec.questions[0].required).toBe(true);
    expect(r.spec.fallback).toEqual({ kind: "service", serviceId: "s1", staffId: null });
  });
  it("refuses another business's service or staff, and plain http", () => {
    expect(cleanSpec({ ...base, fallback: { kind: "service", serviceId: "x" } }, known)).toHaveProperty("error");
    expect(cleanSpec({ ...base, rules: [{ ...base.rules[0], to: { kind: "service", serviceId: "s1", staffId: "zz" } }] }, known)).toHaveProperty("error");
    expect(cleanSpec({ ...base, fallback: { kind: "url", url: "http://example.com" } }, known)).toHaveProperty("error");
  });
  it("refuses a rule on an option that doesn't exist", () => {
    expect(cleanSpec({ ...base, rules: [{ ...base.rules[0], value: "500+" }] }, known)).toEqual({ error: "“500+” isn't an option of “Company size”." });
  });
});

describe("answers and routing", () => {
  const spec = (cleanSpec(base, known) as { spec: Parameters<typeof route>[0] & { questions: never } }).spec;
  const fd = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
  it("needs required answers and real options", () => {
    expect(cleanAnswers((cleanSpec(base, known) as never as { spec: { questions: never } }).spec.questions, fd({}))).toEqual({ error: "Please answer “Your name”." });
    expect(cleanAnswers((cleanSpec(base, known) as never as { spec: { questions: never } }).spec.questions, fd({ q_name: "Ana", q_size: "huge" }))).toHaveProperty("error");
  });
  it("takes the first matching route, ignoring case and accents", () => {
    expect(route(spec, { size: "200+" }).to).toEqual({ kind: "service", serviceId: "s2", staffId: "p1" });
    expect(route(spec, { size: "1-10", need: "We run a CAFE in town" })).toEqual({ to: { kind: "url", url: "https://example.com/cafes" }, rule: 1 });
    expect(route(spec, { size: "1-10" })).toEqual({ to: { kind: "service", serviceId: "s1", staffId: null }, rule: null });
  });
  it("only allows https addresses", () => {
    expect(safeUrl("https://a.example/x")).toBe("https://a.example/x");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("https://user:pw@a.example")).toBeNull();
  });
});
