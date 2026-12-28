import { hasTeam, onTrial } from "./access";

/** What each plan gets from the AI features (Pro and Team). One "write" or "reply" is one request to the model. */

export type AiKind = "write" | "assistant";

export const AI_ALLOWANCE = {
  trial: { write: 10, assistant: 30 },
  pro: { write: 40, assistant: 150 },
  team: { write: 100, assistant: 400 },
} as const satisfies Record<string, Record<AiKind, number>>;

/** Requests a month, shared by all of an account's brands. Free has none; callers check hasPro first. */
export function aiAllowance(b: Parameters<typeof onTrial>[0], kind: AiKind): number {
  return AI_ALLOWANCE[hasTeam(b) ? "team" : onTrial(b) ? "trial" : "pro"][kind];
}

/** Allowances run by calendar month, in UTC. */
export const monthStart = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
export const nextMonth = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

/** Longest notes an owner can give the booking page's assistant. */
export const MAX_NOTES = 2000;
