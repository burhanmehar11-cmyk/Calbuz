import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/db";
import type { DbLike } from "@/db/create";
import { activityEvents } from "@/db/schema";

/**
 * The single writer for the activity and audit history (table activity_events,
 * append-only in the database). Actor identity always comes from server state
 * (the session, the job, the CLI), never from a request body.
 */

export type EventCategory = "customer" | "booking" | "billing" | "messaging" | "staff" | "security" | "system";
export type ActorType = "user" | "staff" | "client" | "system" | "worker" | "anonymous";
export type EventResult = "ok" | "failed" | "denied" | "pending" | "skipped";
export type Channel = "web" | "api" | "job" | "cli" | "email";
type MetaValue = string | number | boolean | null;

export interface NewEvent {
  key: string;
  category: EventCategory;
  actor: { type: ActorType; id?: string | null };
  channel: Channel;
  result: EventResult;
  businessId?: string | null;
  target?: { type: string; id: string } | null;
  reasonCode?: string | null;
  traceId?: string | null;
  causedBy?: string | null;
  occurredAt?: Date;
  metadata?: Record<string, unknown>;
}

/** Keys that could carry personal or secret data are dropped, whatever their value. */
const BLOCKED_KEY = /(email|phone|name|password|token|secret|answer|note|message|body|address|cookie|link|url|code_value)/i;
const KEY_OK = /^[a-z][a-z0-9_]{0,39}$/;

/**
 * Keeps only short, flat, safe metadata: at most 20 keys, primitive values,
 * strings capped at 120 characters, and no keys that hint at personal data.
 */
export function sanitizeMetadata(input: Record<string, unknown> | undefined): Record<string, MetaValue> {
  const out: Record<string, MetaValue> = {};
  if (!input) return out;
  for (const [key, value] of Object.entries(input)) {
    if (Object.keys(out).length >= 20) break;
    if (!KEY_OK.test(key) || BLOCKED_KEY.test(key)) continue;
    if (value === null || typeof value === "boolean") out[key] = value;
    else if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    else if (typeof value === "string") out[key] = value.slice(0, 120);
  }
  return out;
}

export function currentEnvironment(): string {
  return process.env.VERCEL_ENV || (process.env.NODE_ENV === "production" ? "production" : "development");
}

export function newTraceId(): string {
  return `tr_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

function toRow(event: NewEvent) {
  return {
    key: event.key,
    category: event.category,
    environment: currentEnvironment(),
    occurredAt: event.occurredAt ?? new Date(),
    businessId: event.businessId ?? null,
    actorType: event.actor.type,
    actorId: event.actor.id ?? null,
    targetType: event.target?.type ?? null,
    targetId: event.target?.id ?? null,
    channel: event.channel,
    result: event.result,
    reasonCode: event.reasonCode ?? null,
    traceId: event.traceId ?? null,
    causedBy: event.causedBy ?? null,
    metadata: sanitizeMetadata(event.metadata),
  };
}

/** Writes one event, inside the caller's transaction when given. Throws on failure: use for staff actions. */
export async function recordEvent(event: NewEvent, tx: DbLike = db): Promise<string> {
  const [row] = await tx.insert(activityEvents).values(toRow(event)).returning({ id: activityEvents.id });
  return row.id;
}

/** Best effort, for customer flows: a logging failure must never break a booking or a sign-in. */
export async function recordEventSafe(event: NewEvent): Promise<void> {
  try {
    await recordEvent(event);
  } catch (err) {
    console.error("[activity] could not record", event.key, err instanceof Error ? err.message : err);
  }
}
