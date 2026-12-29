import { createElement, Fragment, type ReactNode } from "react";
import type { T } from "./index";

/** A sentence with elements in it: rich(t, "We’ll email {email} soon.", { email: <strong>…</strong> }). */
export const rich = (t: T, text: string, vars: Record<string, ReactNode>): ReactNode => createElement(Fragment, null, ...t.parts<ReactNode>(text, vars));
