import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

/**
 * Finds the sentences the sources hand over for translating: `t("…")`, `t.n(count, "…", "…")`, `rich(t, "…")` and
 * `msg("…")`. For the unit test and for writing the dictionaries, not for the app.
 */
export type Key = { key: string; file: string; line: number };

export const filesIn = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesIn(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [join(dir, e.name)] : [],
  );

/** Every plain text in an expression that picks one: "a", or x ? "a" : "b". */
function texts(e: ts.Expression | undefined): string[] {
  if (!e) return [];
  if (ts.isStringLiteralLike(e)) return [e.text];
  if (ts.isConditionalExpression(e)) return [...texts(e.whenTrue), ...texts(e.whenFalse)];
  if (ts.isParenthesizedExpression(e)) return texts(e.expression);
  return [];
}

export function keysIn(file: string): Key[] {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: Key[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      const called = node.expression.getText(source);
      const add = (key: string) => found.push({ key, file, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 });
      if (called === "t" || called === "msg" || called === "useT()" || called === "t.parts") texts(node.arguments[0]).forEach(add);
      else if (called === "rich") texts(node.arguments[1]).forEach(add);
      else if (called === "t.n") {
        const [one, many] = [texts(node.arguments[1])[0], texts(node.arguments[2])[0]];
        if (one && many) add(`${one}|${many}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const APP_ONLY = /src\/(app\/app|app\/admin|lib\/i18n\/keys)\//;
const EMAIL = /src\/(server\/|lib\/email-shell)/;
/** What the pages of clients need, and what the emails to them need. Shared helpers in src/lib count for both. */
export function wantedKeys(root = "src"): { pages: Key[]; emails: Key[] } {
  const all = filesIn(root).filter((f) => !APP_ONLY.test(f)).flatMap(keysIn);
  return {
    pages: all.filter((k) => !EMAIL.test(k.file)),
    emails: all.filter((k) => EMAIL.test(k.file) || k.file.startsWith(join(root, "lib"))),
  };
}
