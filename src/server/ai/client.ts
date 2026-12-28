import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { recordEventSafe } from "../activity";
import { mockReply } from "./mock";

/**
 * One request to the AI model: JSON in, JSON of a known shape out. The features that use it are
 * hidden until ANTHROPIC_API_KEY is set. AI_MOCK=1 answers from ./mock.ts instead, for tests.
 *
 * The model is the newest one in the provider's Opus line that can answer in a set format, looked up
 * at run time. AI_MODEL picks another by its id (a smaller one costs much less per request).
 */

const LINE = "opus";
const HOUR = 3_600_000;

export const aiMocked = () => process.env.AI_MOCK === "1" && process.env.VERCEL_ENV !== "production";
export const aiReady = () => aiMocked() || !!process.env.ANTHROPIC_API_KEY?.trim();

export type Usage = { input: number; output: number };
const NONE: Usage = { input: 0, output: 0 };

/** "busy": worth trying again later. "declined": the model won't answer this. "failed": anything else. */
export class AiError extends Error {
  constructor(
    readonly code: "busy" | "declined" | "failed",
    readonly usage: Usage = NONE,
  ) {
    super(`AI request ${code}`);
  }
}

type Model = { id: string; effort: boolean; fallbacks: boolean };
type ModelInfo = Anthropic.Beta.BetaModelInfo;

// Everything explicit: the SDK would otherwise read other tools' settings from the environment.
const connect = () =>
  new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY?.trim(),
    authToken: null,
    baseURL: process.env.AI_BASE_URL?.trim() || "https://api.anthropic.com",
    timeout: 20_000,
    maxRetries: 1,
  });

const describe = (m: ModelInfo): Model => ({
  id: m.id,
  effort: !!m.capabilities?.effort.low.supported,
  // Models that can hand a declined request to another one; the smallest can't.
  fallbacks: !!m.allowed_fallback_models?.length,
});

async function listModels(ai: Anthropic): Promise<Model[]> {
  const chosen = process.env.AI_MODEL?.trim();
  if (chosen) return [describe(await ai.beta.models.retrieve(chosen))];
  const usable: ModelInfo[] = [];
  for await (const m of ai.beta.models.list({ limit: 100 })) {
    if (m.line === LINE && m.lifecycle === "active" && m.capabilities?.structured_outputs.supported) usable.push(m);
  }
  usable.sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (!usable.length) throw new Error("No usable AI model on this account");
  return usable.slice(0, 3).map(describe);
}

let known: { at: number; models: Promise<Model[]> } | null = null;

function models(ai: Anthropic): Promise<Model[]> {
  if (!known || Date.now() - known.at > 6 * HOUR) {
    const list = { at: Date.now(), models: listModels(ai) };
    known = list;
    list.models.catch(() => {
      if (known === list) known = null;
    });
  }
  return known.models;
}

/** The newest model can need something this account doesn't have, such as a data retention setting. */
const notForUs = (err: unknown) => err instanceof Anthropic.BadRequestError || err instanceof Anthropic.NotFoundError || err instanceof Anthropic.PermissionDeniedError;

const parse = <S extends z.ZodType>(schema: S, text: string): z.infer<S> | undefined => {
  try {
    const result = schema.safeParse(JSON.parse(text));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
};

let reported = 0;

/** Tells System health that requests are failing, at most every ten minutes. The reason only, never what people typed. */
async function report(kind: string, reason: string) {
  console.error("[ai] request failed", kind, reason);
  if (Date.now() - reported < HOUR / 6) return;
  reported = Date.now();
  await recordEventSafe({ key: "ai.failed", category: "system", actor: { type: "system" }, channel: "web", result: "failed", reasonCode: reason.slice(0, 80), metadata: { kind } });
}

type Ask<S extends z.ZodType> = { kind: "write" | "assistant"; schema: S; system: string; data: unknown; maxTokens: number };

async function send<S extends z.ZodType>(ai: Anthropic, model: Model, ask: Ask<S>, signal: AbortSignal) {
  const message = await ai.beta.messages.create({
    model: model.id,
    max_tokens: ask.maxTokens,
    system: ask.system,
    messages: [{ role: "user", content: JSON.stringify(ask.data) }],
    output_config: { format: betaZodOutputFormat(ask.schema), ...(model.effort ? { effort: "low" as const } : {}) },
    // A request declined by mistake is answered by another model instead of failing.
    ...(model.fallbacks ? { fallbacks: "default" as const, betas: ["server-side-fallback-2026-07-01"] } : {}),
  }, { signal });
  const u = message.usage;
  return {
    stop: message.stop_reason,
    // The answer is the last text block; anything before it is the model getting there.
    text: message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).at(-1) ?? "",
    usage: { input: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), output: u.output_tokens },
  };
}

/** Asks the model and returns its answer in the shape of `schema`. Throws AiError. */
export async function askModel<S extends z.ZodType>(ask: Ask<S>): Promise<{ answer: z.infer<S>; usage: Usage }> {
  if (aiMocked()) {
    const mock = mockReply(ask.kind, ask.data);
    if (mock.error) throw new AiError(mock.error);
    const answer = parse(ask.schema, mock.text);
    if (answer === undefined) throw new AiError("failed");
    return { answer, usage: { input: 900, output: 120 } };
  }
  const ai = connect();
  const spent = { ...NONE };
  // The visitor is waiting: give up in good time, whatever is being retried.
  const signal = AbortSignal.timeout(35_000);
  try {
    const list = await models(ai);
    let model = 0;
    for (let tries = 0; tries < 2; ) {
      let reply;
      try {
        reply = await send(ai, list[model], ask, signal);
      } catch (err) {
        if (!notForUs(err) || model + 1 >= list.length) throw err;
        model += 1;
        continue;
      }
      // Remember the one that works, for this server's next requests.
      if (model > 0) {
        list.splice(0, model);
        model = 0;
      }
      spent.input += reply.usage.input;
      spent.output += reply.usage.output;
      if (reply.stop === "refusal") throw new AiError("declined", spent);
      const answer = reply.stop === "end_turn" ? parse(ask.schema, reply.text) : undefined;
      if (answer !== undefined) return { answer, usage: spent };
      // Cut short or not in the asked shape: discard it. Asking again usually works.
      tries += 1;
    }
    await report(ask.kind, "unusable answer");
    throw new AiError("failed", spent);
  } catch (err) {
    if (err instanceof AiError) throw err;
    const api = err instanceof Anthropic.APIError ? err : null;
    await report(ask.kind, api ? [api.status ?? "no answer", api.type, api.requestID].filter(Boolean).join(" ") : (err as Error).message);
    const later = (api && !api.status) || err instanceof Anthropic.RateLimitError || err instanceof Anthropic.InternalServerError;
    throw new AiError(later ? "busy" : "failed", spent);
  }
}
