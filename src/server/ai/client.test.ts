import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));
const recorded: Record<string, unknown>[] = [];
vi.mock("../activity", () => ({ recordEventSafe: async (e: Record<string, unknown>) => void recorded.push(e) }));

type Reply = { status?: number; body: unknown };
const calls: { path: string; body: Record<string, unknown> | null; headers: Headers }[] = [];
let replies: Record<string, Reply[]>;

/** Stands in for the provider: each path answers with its next queued reply, or repeats its last one. */
const provider = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input instanceof Request ? input.url : input));
  calls.push({ path: url.host + url.pathname, body: init?.body ? JSON.parse(String(init.body)) : null, headers: new Headers(init?.headers) });
  const queue = replies[url.pathname.replace("/v1/", "")] ?? [];
  const reply = queue.length > 1 ? queue.shift()! : queue[0];
  return new Response(JSON.stringify(reply?.body ?? {}), { status: reply?.status ?? 200, headers: { "content-type": "application/json", "request-id": "req_1" } });
};

const model = (id: string, line: string, created: string, extra: Record<string, unknown> = {}) => ({
  type: "model", id, line, display_name: id, lifecycle: "active", created_at: created, allowed_fallback_models: ["other"],
  capabilities: { structured_outputs: { supported: true }, effort: { supported: true, low: { supported: true } } }, ...extra,
});
const list = (...data: unknown[]): Reply => ({ body: { data, has_more: false, first_id: null, last_id: null } });
const message = (text: string, stop = "end_turn"): Reply => ({
  body: { id: "msg_1", type: "message", role: "assistant", model: "m", content: [{ type: "text", text }], stop_reason: stop, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } },
});
const error = (status: number, type: string): Reply => ({ status, body: { type: "error", error: { type, message: "no" } } });

const ask = { kind: "write" as const, schema: z.object({ ok: z.boolean() }), system: "s", data: { q: "secret words" }, maxTokens: 100 };
const fresh = async () => {
  vi.resetModules();
  return import("./client");
};
const messages = () => calls.filter((c) => c.path.endsWith("/v1/messages"));

beforeEach(() => {
  calls.length = 0;
  recorded.length = 0;
  vi.stubGlobal("fetch", provider);
  vi.stubEnv("AI_MOCK", "");
  vi.stubEnv("AI_MODEL", "");
  vi.stubEnv("AI_BASE_URL", "");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
  replies = {
    models: [list(model("old-opus", "opus", "2026-01-01T00:00:00Z"), model("small", "haiku", "2026-12-01T00:00:00Z"), model("new-opus", "opus", "2026-11-01T00:00:00Z"), model("gone-opus", "opus", "2026-12-01T00:00:00Z", { lifecycle: "retired" }))],
    messages: [message('{"ok":true}')],
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("askModel", () => {
  it("is off without a key, and never mocked in production", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const { aiReady } = await fresh();
    expect(aiReady()).toBe(false);
    vi.stubEnv("AI_MOCK", "1");
    expect(aiReady()).toBe(true);
    vi.stubEnv("VERCEL_ENV", "production");
    expect(aiReady()).toBe(false);
  });

  it("uses the newest active model of the line, with our own key and address", async () => {
    // Settings another tool may have left in the environment must not redirect the request.
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://elsewhere.example");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "someone-elses");
    const { askModel } = await fresh();
    expect(await askModel(ask)).toEqual({ answer: { ok: true }, usage: { input: 10, output: 5 } });
    const [sent] = messages();
    expect(sent.path).toBe("api.anthropic.com/v1/messages");
    expect(sent.headers.get("authorization")).toBe("Bearer test-key");
    expect(sent.headers.get("anthropic-beta")).toContain("server-side-fallback");
    expect(sent.body).toMatchObject({ model: "new-opus", max_tokens: 100, system: "s", fallbacks: "default", output_config: { effort: "low", format: { type: "json_schema" } } });
    expect(sent.body?.messages).toEqual([{ role: "user", content: '{"q":"secret words"}' }]);
    // The list of models is remembered.
    await askModel(ask);
    expect(calls.filter((c) => c.path.endsWith("/v1/models"))).toHaveLength(1);
  });

  it("uses AI_MODEL when set, without options the model doesn't have", async () => {
    vi.stubEnv("AI_MODEL", "tiny");
    replies["models/tiny"] = [{ body: model("tiny", "haiku", "2026-12-01T00:00:00Z", { allowed_fallback_models: [], capabilities: { structured_outputs: { supported: true }, effort: { supported: false, low: { supported: false } } } }) }];
    const { askModel } = await fresh();
    await askModel(ask);
    const [sent] = messages();
    expect(sent.body?.model).toBe("tiny");
    expect(sent.body).not.toHaveProperty("fallbacks");
    expect(sent.body?.output_config).not.toHaveProperty("effort");
  });

  it("moves to the next model when the account can't use the newest, and remembers", async () => {
    replies.messages = [error(400, "invalid_request_error"), message('{"ok":true}')];
    const { askModel } = await fresh();
    await askModel(ask);
    await askModel(ask);
    expect(messages().map((c) => c.body?.model)).toEqual(["new-opus", "old-opus", "old-opus"]);
  });

  it("asks once more after an unusable answer, then gives up and reports it", async () => {
    replies.messages = [message('{"ok":tr', "max_tokens"), message('{"ok":false}')];
    const { askModel, AiError } = await fresh();
    expect(await askModel(ask)).toEqual({ answer: { ok: false }, usage: { input: 20, output: 10 } });
    replies.messages = [message('{"ok":"maybe"}')];
    const failed = await askModel(ask).catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(AiError);
    expect(failed).toMatchObject({ code: "failed", usage: { input: 20, output: 10 } });
    expect(recorded).toMatchObject([{ key: "ai.failed", reasonCode: "unusable answer" }]);
  });

  it("never uses an answer that broke the asked shape, even if it parses", async () => {
    replies.messages = [message('{"ok":true}', "schema_enforcement_failed"), message('{"ok":false}')];
    const { askModel } = await fresh();
    expect((await askModel(ask)).answer).toEqual({ ok: false });
  });

  it("says declined for a refusal, and busy when the provider is overloaded", async () => {
    replies.messages = [message("", "refusal")];
    const { askModel } = await fresh();
    await expect(askModel(ask)).rejects.toMatchObject({ code: "declined" });
    expect(recorded).toEqual([]);
    replies.messages = [error(529, "overloaded_error")];
    await expect(askModel(ask)).rejects.toMatchObject({ code: "busy" });
  }, 15_000);

  it("records why it failed, never what was typed", async () => {
    replies.models = [error(401, "authentication_error")];
    const { askModel } = await fresh();
    await expect(askModel(ask)).rejects.toMatchObject({ code: "failed" });
    expect(recorded).toHaveLength(1);
    expect(recorded[0].reasonCode).toBe("401 authentication_error req_1");
    expect(JSON.stringify([recorded, vi.mocked(console.error).mock.calls])).not.toContain("secret words");
    // A wrong key isn't remembered: the next request looks the models up again.
    replies.models = [list(model("new-opus", "opus", "2026-11-01T00:00:00Z"))];
    expect((await askModel(ask)).answer).toEqual({ ok: true });
  });
});
