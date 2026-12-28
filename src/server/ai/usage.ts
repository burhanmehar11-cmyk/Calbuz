import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { and, count, eq, gte, isNotNull, lt, sql, sum } from "drizzle-orm";
import { db } from "@/db";
import { aiUsage, type Business } from "@/db/schema";
import { ipNetwork, signInIp } from "@/lib/acquisition";
import { aiAllowance, monthStart, nextMonth, type AiKind } from "@/lib/ai-plan";
import { notify } from "../notifications";
import type { Usage } from "./client";

/**
 * Keeps AI spending within bounds: a monthly allowance per account, a limit per visitor on public
 * pages, and one for all of CalBuz per day (AI_DAILY_LIMIT). Rows hold counts, never what was typed.
 */

const VISITOR_PER_HOUR = 15;
const VISITOR_PER_DAY = 40;
export const dailyLimit = () => Number(process.env.AI_DAILY_LIMIT) || 1000;

/** Brands share their main workspace's allowance. */
const accountOf = (b: Pick<Business, "id" | "brandOf">) => b.brandOf ?? b.id;

type Account = Pick<Business, "id" | "brandOf" | "plan" | "trialEndsAt" | "paddleSubscriptionId">;

/** How much of this month's allowance is used, and when it starts again. */
export async function aiMonth(b: Account, kind: AiKind, now = new Date()) {
  const [row] = await db
    .select({ n: count() })
    .from(aiUsage)
    .where(and(eq(aiUsage.businessId, accountOf(b)), eq(aiUsage.kind, kind), gte(aiUsage.createdAt, monthStart(now))));
  const limit = aiAllowance(b, kind);
  return { used: Math.min(row.n, limit), limit, left: Math.max(0, limit - row.n), resets: nextMonth(now) };
}

/** Who is asking, as a hash that is different every day, or one shared label when the address is unknown. */
export async function visitorKey(): Promise<string> {
  const ip = signInIp(await headers(), process.env.VERCEL === "1", process.env.VERCEL_ENV !== "production" && process.env.CALBUZ_TEST_IP === "1");
  if (!ip) return "unknown";
  const day = new Date().toISOString().slice(0, 10);
  return createHmac("sha256", process.env.ANTHROPIC_API_KEY || "local").update(`${day} ${ipNetwork(ip)}`).digest("base64url").slice(0, 22);
}

export type Turn = { id: string } | { stop: "month" | "visitor" | "today" };

/** Counts one request against every limit, before it is made. */
export async function takeTurn(b: Account & Pick<Business, "name">, kind: AiKind, visitor: string | null = null): Promise<Turn> {
  const now = new Date();
  const since = (ms: number) => new Date(now.getTime() - ms);
  const day = since(86_400_000);
  const [month, [today], [mine]] = await Promise.all([
    aiMonth(b, kind, now),
    db.select({ n: count() }).from(aiUsage).where(gte(aiUsage.createdAt, day)),
    visitor
      ? db
          .select({ day: count(), hour: sql<number>`count(*) filter (where ${aiUsage.createdAt} >= ${since(3_600_000).toISOString()})`.mapWith(Number) })
          .from(aiUsage)
          .where(and(gte(aiUsage.createdAt, day), eq(aiUsage.visitor, visitor)))
      : [{ day: 0, hour: 0 }],
  ]);
  if (!month.left) return { stop: "month" };
  if (mine.hour >= VISITOR_PER_HOUR || mine.day >= VISITOR_PER_DAY) return { stop: "visitor" };
  if (today.n >= dailyLimit()) {
    console.error("[ai] daily limit reached", dailyLimit());
    return { stop: "today" };
  }
  const [row] = await db.insert(aiUsage).values({ businessId: accountOf(b), kind, visitor }).returning({ id: aiUsage.id });
  if (kind === "assistant" && month.left === 1)
    await notify({
      businessId: b.id,
      kind: "ai.limit",
      title: "Your AI assistant has used this month's replies",
      body: "It's hidden from your booking page until next month. Clients can still book as usual.",
      href: "/app/settings/assistant",
    });
  return { id: row.id };
}

/** What the request used. */
export async function finishTurn(id: string, usage: Usage) {
  await db.update(aiUsage).set({ inputTokens: usage.input, outputTokens: usage.output }).where(eq(aiUsage.id, id));
}

/** The model never answered, so the request doesn't count. */
export async function returnTurn(id: string) {
  await db.delete(aiUsage).where(eq(aiUsage.id, id));
}

/** For System health: requests in the last day, and this month with their tokens. */
export async function aiTotals(now = new Date()) {
  const [[day], [month]] = await Promise.all([
    db.select({ n: count() }).from(aiUsage).where(gte(aiUsage.createdAt, new Date(now.getTime() - 86_400_000))),
    db
      .select({ n: count(), input: sum(aiUsage.inputTokens).mapWith(Number), output: sum(aiUsage.outputTokens).mapWith(Number) })
      .from(aiUsage)
      .where(gte(aiUsage.createdAt, monthStart(now))),
  ]);
  return { day: day.n, month: month.n, input: month.input ?? 0, output: month.output ?? 0 };
}

/** The visitor hashes are only needed for a day: the daily job forgets older ones. */
export async function forgetVisitors(now = new Date()) {
  await db.update(aiUsage).set({ visitor: null }).where(and(isNotNull(aiUsage.visitor), lt(aiUsage.createdAt, new Date(now.getTime() - 2 * 86_400_000))));
}
